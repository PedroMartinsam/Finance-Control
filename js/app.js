// Entrada do aplicativo: confere a sessão, monta o menu e troca as telas pelo endereço (#/painel, #/contas…).
import { h, replace } from './utils/dom.js';
import { icon } from './utils/icons.js';
import { explain, isExpired } from './utils/errors.js';
import { configProblem } from './config/supabase.js';
import { getSession, signOut, signIn, onAuth } from './services/auth.js';
import { boot, refresh, store } from './services/store.js';
import { clearCharts } from './components/charts.js';
import { openForm, openDialog, field, input, button, toast } from './components/ui.js';
import { openEntryForm } from './components/entry-form.js';
import * as dashboard from './pages/dashboard.js';
import * as movements from './pages/movements.js';
import * as bills from './pages/bills.js';
import * as cards from './pages/cards.js';
import * as planning from './pages/planning.js';
import * as reports from './pages/reports.js';
import * as settings from './pages/settings.js';

const PAGES = {
  painel: { title: 'Painel', icon: 'panel', page: dashboard }, movimentacoes: { title: 'Histórico', icon: 'list', page: movements },
  contas: { title: 'Contas a pagar', short: 'Contas', icon: 'calendar', page: bills }, cartoes: { title: 'Cartões', icon: 'card', page: cards },
  planejamento: { title: 'Planejamento', icon: 'target', page: planning }, relatorios: { title: 'Relatórios', icon: 'chart', page: reports }, ajustes: { title: 'Ajustes', icon: 'gear', page: settings },
};
const root = document.getElementById('app');
let main, token = 0, leaving = false, lastRefresh = Date.now(), relogin = null;

/** Endereço atual: { name, params }. Filtros ficam na URL, então voltar e atualizar a página os preservam. */
export function route() {
  const [name, query] = location.hash.replace(/^#\/?/, '').split('?');
  return { name: PAGES[name] ? name : 'painel', params: Object.fromEntries(new URLSearchParams(query)) };
}
export function go(name, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const next = `#/${name}${query ? `?${query}` : ''}`;
  if (location.hash === next) render(); else location.hash = next;
}

function shell() {
  const link = (key, cls = '') => h('a', { href: `#/${key}`, class: `nav-link ${cls}`, dataset: { page: key } }, icon(PAGES[key].icon), h('span', {}, PAGES[key].short || PAGES[key].title));
  const add = () => button('Novo lançamento', () => openEntryForm(), { kind: 'is-primary', iconName: 'plus', title: 'Atalho: tecla N' });
  main = h('main', { id: 'conteudo', tabindex: -1 });
  replace(root,
    h('nav', { class: 'sidebar', 'aria-label': 'Principal' }, h('div', { class: 'brand' }, h('img', { src: './assets/icon.svg', alt: '', width: 28, height: 28 }), 'Finance Control'), add(),
      h('div', { class: 'nav-links' }, Object.keys(PAGES).map((k) => link(k))), h('button', { class: 'nav-link', type: 'button', onclick: leave }, icon('logout'), h('span', {}, 'Sair'))),
    main,
    h('nav', { class: 'bottombar', 'aria-label': 'Principal' }, link('painel'), link('movimentacoes'), h('button', { class: 'fab', type: 'button', 'aria-label': 'Novo lançamento', onclick: () => openEntryForm() }, icon('plus')), link('contas'),
      h('button', { class: 'nav-link', type: 'button', dataset: { page: 'mais' }, onclick: openMore }, icon('more'), h('span', {}, 'Mais'))));
}
function openMore() {
  const d = openDialog({ title: 'Mais', body: h('div', { class: 'dialog-body menu' }, ['cartoes', 'planejamento', 'relatorios', 'ajustes'].map((k) => h('a', { class: 'nav-link', href: `#/${k}`, onclick: () => d.close() }, icon(PAGES[k].icon), PAGES[k].title)),
    h('button', { class: 'nav-link', type: 'button', onclick: leave }, icon('logout'), 'Sair')) });
}
async function leave() { leaving = true; document.querySelectorAll('dialog').forEach((d) => d.remove()); await signOut(); location.replace('./login.html'); }

// A tela é redesenhada a cada filtro: o foco volta para o controle equivalente, para quem usa o teclado.
const labelOf = (el) => el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.textContent;
function focusKey() { const el = document.activeElement; return main.contains(el) && el !== main ? { tag: el.tagName, label: labelOf(el) } : null; }
function restoreFocus(key) { if (key && !document.querySelector('dialog[open]')) ([...main.querySelectorAll(key.tag)].find((el) => labelOf(el) === key.label && !el.disabled) || main).focus({ preventScroll: true }); }

async function render({ keepScroll = false } = {}) {
  const mine = ++token, { name, params } = route(), { title, page } = PAGES[name];
  document.title = `${title} | Finance Control`;
  root.querySelectorAll('[data-page]').forEach((el) => { const on = el.dataset.page === name || (el.dataset.page === 'mais' && !['painel', 'movimentacoes', 'contas'].includes(name)); if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); });
  main.setAttribute('aria-busy', 'true');
  if (!keepScroll) window.scrollTo(0, 0);
  try {
    if (!keepScroll && Date.now() - lastRefresh > 5000) { await refresh(); lastRefresh = Date.now(); }
    const view = await page.render({ params, title, go: (p) => go(name, { ...params, ...p }), nav: go });
    if (mine !== token) return;                 // o usuário já foi para outra tela
    const focused = focusKey();
    clearCharts(); replace(main, view); restoreFocus(focused);
  } catch (e) {
    if (mine !== token) return;
    console.error(e);
    if (isExpired(e)) document.dispatchEvent(new CustomEvent('session-expired'));
    clearCharts(); replace(main, h('div', { class: 'empty' }, h('strong', {}, 'Não foi possível carregar esta tela'), h('p', {}, explain(e).replace('O que você digitou continua aqui: v', 'V')), button('Tentar de novo', () => render())));
  } finally { if (mine === token) main.removeAttribute('aria-busy'); }
}

/** Sessão vencida: pede a senha por cima da tela, sem perder um formulário aberto. */
function askLogin() {
  if (relogin || leaving) return;
  const pass = input({ type: 'password', autocomplete: 'current-password' }), user = input({ type: 'email', value: store.user.email, readonly: true, autocomplete: 'username' });
  const open = document.querySelector('dialog[open] form[data-dirty]');
  relogin = openForm({ title: 'Entre de novo', submitLabel: 'Entrar', askBeforeClose: { title: 'Sair do sistema?', text: open ? 'O formulário que está aberto será perdido.' : 'Você volta para a tela de login.', confirm: 'Sair', danger: true }, fields: [h('p', { class: 'form-lead' }, 'Sua sessão terminou. Depois de entrar, você continua de onde parou.'), field('E-mail', user), field('Senha', pass)],
    submit: async () => { await signIn(store.user.email, pass.value); relogin = null; document.querySelectorAll('dialog[open] .form-error').forEach((x) => { x.hidden = true; }); return { toast: 'Sessão retomada.' }; }, onSaved: () => { if (!document.querySelector('dialog[open]')) return render(); } });
  relogin.dialog.addEventListener('close', () => { if (relogin) { relogin = null; leave(); } });
  pass.focus();
}

async function start() {
  if (window.top !== window.self) return replace(root, h('p', { class: 'splash' }, 'Abra o Finance Control diretamente no navegador.'));
  if (configProblem()) return location.replace('./login.html');
  let session;
  try {
    session = await getSession();
    if (!session) return location.replace('./login.html');
    await boot(session.user);
  } catch (e) {
    if (isExpired(e) || e?.name === 'AuthApiError') { await signOut(); return location.replace('./login.html'); }
    console.error(e);
    return replace(root, h('div', { class: 'empty is-page' }, h('strong', {}, 'Não foi possível abrir'), h('p', {}, explain(e).replace('O que você digitou continua aqui: v', 'V')), button('Tentar de novo', () => location.reload()), button('Sair', leave, { kind: 'is-quiet' })));
  }
  shell();
  onAuth((event, s) => {
    if (event === 'SIGNED_OUT') askLogin();
    if (s?.user && s.user.id !== store.user.id) location.reload();
  });
  document.addEventListener('session-expired', askLogin);
  document.addEventListener('leave', leave);
  document.addEventListener('data-stale', () => refresh().then(() => render({ keepScroll: true })).catch((e) => console.error(e)));
  document.addEventListener('data-changed', () => { lastRefresh = Date.now(); render({ keepScroll: true }); });
  document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
  let current = location.href;
  window.addEventListener('hashchange', () => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (top) { history.pushState(null, '', current); top.dispatchEvent(new Event('cancel', { cancelable: true })); return; }  // "voltar" fecha a janela, não troca a tela
    current = location.href; render();
  });
  window.addEventListener('beforeunload', (e) => { if (!leaving && document.querySelector('dialog[open] form[data-dirty]')) e.preventDefault(); });
  window.addEventListener('offline', () => toast('Você está sem internet. Nada será salvo até a conexão voltar.', { error: true }));
  document.addEventListener('visibilitychange', async () => {     // voltou à aba: busca o que mudou em outro aparelho
    if (document.hidden || Date.now() - lastRefresh < 60000 || document.querySelector('dialog[open]')) return;
    lastRefresh = Date.now();
    try { await refresh(); render({ keepScroll: true }); } catch (e) { if (isExpired(e)) askLogin(); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    e.preventDefault(); openEntryForm();
  });
  render();
}
start();
