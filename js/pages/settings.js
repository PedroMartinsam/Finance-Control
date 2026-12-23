import { h } from '../utils/dom.js';
import { CATEGORY_ICONS, icon } from '../utils/icons.js';
import { newId, today, dateBR } from '../utils/format.js';
import { store, saveAccount, deleteAccount, saveCategory, deleteCategory } from '../services/store.js';
import { setPassword } from '../services/auth.js';
import { exportEverything } from '../services/reports.js';
import { catMark, amount } from '../components/bits.js';
import { panel, button, iconButton, openForm, field, input, FieldError, confirmDialog, toast, guarded, segmented } from '../components/ui.js';
import { rows } from '../components/lists.js';
import { openAccountForm, ACCOUNT_TYPES } from '../components/account-form.js';
import { openEntryForm } from '../components/entry-form.js';
import { download } from '../utils/csv.js';
import { changed } from '../utils/events.js';

const ICON_NAMES = { tag: 'Etiqueta', utensils: 'Talheres', home: 'Casa', bus: 'Ônibus', fuel: 'Bomba de combustível', heart: 'Coração', book: 'Livro', smile: 'Rosto', repeat: 'Repetição', bag: 'Sacola', card: 'Cartão', file: 'Documento', wallet: 'Carteira', laptop: 'Computador', tool: 'Ferramenta', percent: 'Porcentagem', trend: 'Gráfico' };

function openCategory(c, kind) {
  const id = newId(), name = input({ value: c?.name || '', maxlength: 60 }), color = input({ type: 'color', value: c?.color || '#338ced' });
  let chosen = c?.icon || 'tag';
  const icons = h('div', { class: 'icon-grid', role: 'group', 'aria-label': 'Ícone' }, CATEGORY_ICONS.map((k) => h('button', { type: 'button', class: 'btn-icon', 'aria-label': ICON_NAMES[k], 'aria-pressed': String(k === chosen), onclick: (e) => { chosen = k; for (const b of icons.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, icon(k))));
  const kindSel = segmented('Tipo', [{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }], kind);
  openForm({ title: c ? 'Editar categoria' : 'Nova categoria', submitLabel: 'Salvar categoria', onSaved: changed, fields: [!c && kindSel.el, field('Nome', name), field('Cor', color), h('div', { class: 'field' }, h('span', { class: 'label' }, 'Ícone'), icons)],
    submit: async () => { if (!name.value.trim()) throw new FieldError(name, 'Dê um nome à categoria.'); await saveCategory(c, { ...(c ? {} : { id }), name: name.value.trim(), color: color.value.toLowerCase(), icon: chosen, ...(c ? {} : { kind: kindSel.value }) }); return { toast: 'Categoria salva.' }; } });
}
/** Exclui; se houver lançamentos ligados, o banco recusa e a tela oferece arquivar. */
const removeOrArchive = (item, remove, archive) => guarded(async () => {
  if (!await confirmDialog({ title: `Excluir ${item.name}?`, text: 'Se já houver lançamentos, você poderá arquivar para manter o histórico.', confirm: 'Excluir', danger: true })) return;
  try { await remove(item.id); toast('Excluído.'); } catch (e) {
    if (e.code !== '23503') throw e;
    if (!await confirmDialog({ title: `${item.name} tem lançamentos`, text: 'Arquivar tira das opções de novos lançamentos e mantém todo o histórico.', confirm: 'Arquivar' })) return;
    await archive(item, { archived_at: new Date().toISOString() }); toast('Arquivado.');
  }
  await changed();
});
const restore = (item, save) => button('Reativar', guarded(async () => { await save(item, { archived_at: null }); toast('Reativado.'); await changed(); }), { small: true, 'aria-label': `Reativar ${item.name}` });

function openPassword() {
  const a = input({ type: 'password', autocomplete: 'new-password' }), b = input({ type: 'password', autocomplete: 'new-password' });
  openForm({ title: 'Trocar senha', submitLabel: 'Trocar senha', fields: [field('Nova senha', a, { hint: 'Pelo menos 10 caracteres.' }), field('Repita a senha', b)],
    submit: async () => { if (a.value.length < 10) throw new FieldError(a, 'Use pelo menos 10 caracteres.'); if (a.value !== b.value) throw new FieldError(b, 'As senhas não são iguais.'); await setPassword(a.value); return { toast: 'Senha trocada.' }; } });
}

export async function render({ title }) {
  const catList = (kind) => rows(store.categories.filter((c) => c.kind === kind).map((c) => h('li', { class: 'with-action' }, h('div', { class: `row-item is-static${c.archived_at ? ' is-cancelled' : ''}` }, catMark(c.id), h('span', { class: 'row-main' }, h('strong', {}, c.name), c.archived_at && h('small', {}, 'Arquivada'))),
    c.archived_at ? restore(c, saveCategory) : h('span', { class: 'actions' }, iconButton('edit', `Editar ${c.name}`, () => openCategory(c, kind)), iconButton('trash', `Excluir ${c.name}`, removeOrArchive(c, deleteCategory, saveCategory))))));
  return [h('header', { class: 'page-head' }, h('h1', {}, title)),
    panel(['Contas', h('span', { class: 'button-row' }, store.accounts.filter((a) => !a.archived_at).length > 1 && button('Transferir', () => openEntryForm({ kind: 'transfer' }), { small: true, iconName: 'swap' }), button('Nova conta', () => openAccountForm(), { small: true, iconName: 'plus' }))],
      store.accounts.length ? rows(store.accounts.map((a) => h('li', { class: 'with-action' }, h('div', { class: `row-item is-static${a.archived_at ? ' is-cancelled' : ''}` }, h('span', { class: 'row-main' }, h('strong', {}, a.name), h('small', {}, [ACCOUNT_TYPES.find((t) => t.value === a.type).label, `desde ${dateBR(a.opening_date)}`, !a.is_available && 'fora do saldo disponível', a.archived_at && 'arquivada'].filter(Boolean).join(', '))), h('span', { class: 'row-end' }, amount(a.balance, +a.balance < 0 ? 'is-out' : ''))),
        a.archived_at ? restore(a, saveAccount) : h('span', { class: 'actions' }, iconButton('edit', `Editar ${a.name}`, () => openAccountForm(a)), iconButton('trash', `Excluir ${a.name}`, removeOrArchive(a, deleteAccount, saveAccount)))))) : h('p', { class: 'hint' }, 'Nenhuma conta ainda.')),
    h('div', { class: 'grid-2' }, panel(['Categorias de despesa', button('Nova', () => openCategory(null, 'expense'), { small: true, iconName: 'plus', 'aria-label': 'Nova categoria de despesa' })], catList('expense')), panel(['Categorias de receita', button('Nova', () => openCategory(null, 'income'), { small: true, iconName: 'plus', 'aria-label': 'Nova categoria de receita' })], catList('income'))),
    panel('Seus dados', h('p', { class: 'sub' }, 'Baixe uma cópia completa de tempos em tempos e guarde num lugar seguro. O arquivo serve para consulta e segurança; o sistema não tem uma tela para restaurá-lo. Ele contém todas as suas finanças: não o envie para o GitHub.'), h('div', { class: 'button-row' }, button('Baixar cópia completa (JSON)', guarded(async () => { download(`finance-control_${today()}.json`, JSON.stringify(await exportEverything(), null, 1), 'application/json'); toast('Cópia baixada.'); }), { iconName: 'download' }))),
    panel('Acesso', h('p', { class: 'sub' }, `Você entrou como ${store.user.email}.`), h('div', { class: 'button-row' }, button('Trocar senha', openPassword), button('Sair', () => document.dispatchEvent(new CustomEvent('leave')), { kind: 'is-quiet', iconName: 'logout' })))];
}
