import { h, replace } from './utils/dom.js';
import { configProblem } from './config/supabase.js';
import { getSession, signIn, requestReset, setPassword, onAuth } from './services/auth.js';
import { field, input } from './components/ui.js';
import { explain } from './utils/errors.js';

const root = document.getElementById('login');
const home = () => location.replace('./index.html');
const box = (title, ...content) => replace(root, h('div', { class: 'login-brand' }, h('img', { src: './assets/icon.svg', alt: '', width: 40, height: 40 }), 'Finance Control'), h('h1', {}, title), ...content);

function form(fields, label, submit, ...after) {
  const msg = h('p', { class: 'form-error', role: 'alert', hidden: true }), btn = h('button', { class: 'btn is-primary', type: 'submit' }, label);
  return h('form', { novalidate: true, onsubmit: async (e) => {
    e.preventDefault(); if (btn.disabled) return;
    btn.disabled = true; msg.hidden = true;
    try { await submit(); } catch (err) { msg.textContent = err.friendly || explain(err).replace('O que você digitou continua aqui: v', 'V'); msg.hidden = false; } finally { btn.disabled = false; }
  } }, fields, msg, btn, ...after);
}
const link = (text, onclick) => h('button', { class: 'btn-link', type: 'button', onclick }, text);
const friendly = (text) => Object.assign(new Error(text), { friendly: text });

function showSignIn(note) {
  const email = input({ type: 'email', autocomplete: 'username', required: true }), pass = input({ type: 'password', autocomplete: 'current-password', required: true });
  box('Entrar', note && h('p', { class: 'form-lead' }, note), form([field('E-mail', email), field('Senha', pass)], 'Entrar', async () => {
    if (!email.value.trim() || !pass.value) throw friendly('Preencha o e-mail e a senha.');
    await signIn(email.value.trim(), pass.value); home();
  }, link('Esqueci minha senha', () => showForgot(email.value))));
  email.focus();
}
function showForgot(value) {
  const email = input({ type: 'email', autocomplete: 'username', value });
  box('Recuperar senha', h('p', { class: 'form-lead' }, 'Enviaremos um link para você criar outra senha.'), form([field('E-mail', email)], 'Enviar link', async () => {
    if (!email.value.trim()) throw friendly('Preencha o e-mail.');
    await requestReset(email.value.trim());
    showSignIn('Se este e-mail tiver acesso, o link chega em alguns minutos.');
  }, link('Voltar', () => showSignIn())));
  email.focus();
}
function showNewPassword() {
  const a = input({ type: 'password', autocomplete: 'new-password' }), b = input({ type: 'password', autocomplete: 'new-password' });
  box('Criar nova senha', form([field('Nova senha', a, { hint: 'Pelo menos 10 caracteres.' }), field('Repita a senha', b)], 'Salvar senha', async () => {
    if (a.value.length < 10) throw friendly('Use pelo menos 10 caracteres.');
    if (a.value !== b.value) throw friendly('As senhas não são iguais.');
    await setPassword(a.value); sessionStorage.removeItem('fc:recovery'); home();
  }));
  a.focus();
}

async function start() {
  if (window.top !== window.self) return replace(root, h('p', {}, 'Abra o Finance Control diretamente no navegador.'));
  const problem = configProblem();
  if (problem) return box('Falta configurar', h('p', { class: 'form-lead' }, problem), h('p', {}, 'O passo a passo está no README.'));
  if (/type=(recovery|invite)/.test(location.hash)) sessionStorage.setItem('fc:recovery', '1');   // sobrevive ao F5
  const recovery = !!sessionStorage.getItem('fc:recovery'), failed = /error_code=/.test(location.hash);
  onAuth((event) => { if (event === 'PASSWORD_RECOVERY') showNewPassword(); });
  const session = await getSession().catch(() => null);
  if (recovery || failed) history.replaceState(null, '', location.pathname);
  if (recovery && session) return showNewPassword();
  if (session) return home();
  sessionStorage.removeItem('fc:recovery');
  showSignIn(failed ? 'Este link expirou ou já foi usado. Peça outro.' : null);
}
start();
