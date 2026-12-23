import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { today, lastDay, isDate, dateBR, monthName } from '../utils/format.js';
import { listEntries, allEntries, deleteTransaction } from '../services/transactions.js';
import { deletePurchase, getPurchase } from '../services/cards.js';
import { getTransaction } from '../services/transactions.js';
import { store, placeOf } from '../services/store.js';
import { monthNav, entryAmount, catMark, catName, badge, KIND_LABEL, METHOD_LABEL } from '../components/bits.js';
import { empty, button, iconButton, select, input, field, guarded, toast, confirmDialog } from '../components/ui.js';
import { openEntry, openEntryForm, removeEntry } from '../components/entry-form.js';
import { toCSV, download } from '../utils/csv.js';
import { changed } from '../utils/events.js';

const SIZE = 50;
const STATUS_TEXT = { paid: 'Pago', pending: 'Pendente', cancelled: 'Cancelado', card: 'Cartão' };

async function remove(e) {
  let ok;
  if (e.source === 'installment') {
    const p = await getPurchase(e.purchase_id);
    ok = p.kind === 'purchase' ? await removeEntry(p, true) : await confirmDialog({ title: `Excluir “${p.description}”?`, text: 'O saldo do cartão é recalculado.', confirm: 'Excluir', danger: true }) && await deletePurchase(p.id);
  } else {
    const t = await getTransaction(e.id);
    ok = ['income', 'expense'].includes(t.kind) ? await removeEntry(t) : await confirmDialog({ title: `Excluir “${t.description}”?`, text: 'O saldo das contas é recalculado.', confirm: 'Excluir', danger: true }) && await deleteTransaction(t.id);
  }
  if (ok) { toast('Excluído.'); await changed(); }
}

export async function render({ params, title, go }) {
  const custom = isDate(params.de) && isDate(params.ate), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes || '') ? params.mes : today().slice(0, 7);
  const [place, placeId] = (params.onde || '').split(':'), uuid = /^[0-9a-f-]{36}$/;
  const f = { from: custom ? params.de : `${ym}-01`, to: custom ? params.ate : lastDay(ym), search: params.busca?.trim(), type: KIND_TYPES.includes(params.tipo) ? params.tipo : null, category: uuid.test(params.categoria || '') ? params.categoria : null, account: place === 'conta' && uuid.test(placeId) ? placeId : null, card: place === 'cartao' && uuid.test(placeId) ? placeId : null };
  const page = Math.max(0, (parseInt(params.p, 10) || 1) - 1);
  const { rows, count } = await listEntries(f, page, SIZE);
  if (page && !rows.length) { go({ p: '' }); return []; }
  const set = (x) => go({ p: '', ...x }), filtered = !!(f.search || f.type || f.category || f.account || f.card || custom);

  const search = input({ type: 'search', value: params.busca || '', placeholder: 'Buscar por descrição', 'aria-label': 'Buscar por descrição', maxlength: 60 });
  const from = input({ type: 'date', value: f.from }), to = input({ type: 'date', value: f.to });
  const setRange = (e) => { e.preventDefault(); if (!from.value || !to.value || from.value > to.value) toast('A data inicial precisa ser antes da final.', { error: true }); else set({ de: from.value, ate: to.value, mes: '' }); };
  const filters = h('div', { class: 'filters' },
    h('form', { class: 'search', role: 'search', onsubmit: (e) => { e.preventDefault(); set({ busca: search.value.trim() }); } }, icon('search'), search, h('button', { class: 'btn is-small', type: 'submit' }, 'Buscar')),
    select([{ value: '', label: 'Todos os tipos' }, { value: 'income', label: 'Receitas' }, { value: 'expense', label: 'Despesas' }, { value: 'transfer', label: 'Transferências' }, { value: 'card_payment', label: 'Pagamentos de cartão' }], f.type || '', { 'aria-label': 'Tipo', onchange: (e) => set({ tipo: e.target.value }) }),
    select([{ value: '', label: 'Todas as categorias' }, { group: 'Despesas', items: store.categories.filter((c) => c.kind === 'expense').map((c) => ({ value: c.id, label: c.name })) }, { group: 'Receitas', items: store.categories.filter((c) => c.kind === 'income').map((c) => ({ value: c.id, label: c.name })) }], f.category || '', { 'aria-label': 'Categoria', onchange: (e) => set({ categoria: e.target.value }) }),
    select([{ value: '', label: 'Todas as contas e cartões' }, { group: 'Contas', items: store.accounts.map((a) => ({ value: `conta:${a.id}`, label: a.name })) }, { group: 'Cartões', items: store.cards.map((c) => ({ value: `cartao:${c.id}`, label: c.name })) }], params.onde || '', { 'aria-label': 'Conta ou cartão', onchange: (e) => set({ onde: e.target.value }) }),
    h('details', { class: 'range', open: custom }, h('summary', {}, 'Escolher datas'), h('form', { class: 'range-form', novalidate: true, onsubmit: setRange }, field('De', from), field('Até', to), h('button', { class: 'btn', type: 'submit' }, 'Aplicar'))),
    filtered && button('Limpar filtros', () => set({ busca: '', tipo: '', categoria: '', onde: '', de: '', ate: '' }), { small: true, kind: 'is-quiet' }));

  const exportCsv = guarded(async () => {
    const all = await allEntries(f);
    download(`movimentacoes_${f.from}_${f.to}.csv`, toCSV([['Data', 'Descrição', 'Tipo', 'Categoria', 'Conta ou cartão', 'Forma de pagamento', 'Parcela', 'Situação', 'Vencimento', 'Pago em', 'Valor', 'Conta como receita', 'Conta como despesa', 'Observações'],
      ...all.map((e) => [dateBR(e.date), e.description, KIND_LABEL[e.kind], catName(e.category_id), placeOf(e), METHOD_LABEL[e.payment_method], e.installment_label ? `parcela ${e.installment_label.replace('/', ' de ')}` : '', STATUS_TEXT[e.status], dateBR(e.due_date), dateBR(e.paid_on), Number(e.amount), Number(e.income_amount), Number(e.expense_amount), e.notes])]));
    toast(`${all.length} movimentações exportadas.`);
  });

  const list = h('div', { class: 'panel flush' }, h('table', { class: 'entries' }, h('caption', { class: 'sr-only' }, 'Movimentações do período'),
    h('thead', {}, h('tr', {}, ['Data', 'Descrição', 'Categoria', 'Conta', 'Valor', 'Ações'].map((x) => h('th', { scope: 'col', class: x === 'Valor' ? 'num' : '' }, x === 'Ações' ? h('span', { class: 'sr-only' }, x) : x)))),
    h('tbody', {}, rows.map((e) => h('tr', { class: e.status === 'cancelled' ? 'is-cancelled' : '' },
      h('td', { class: 'c-date' }, dateBR(e.date)), h('td', { class: 'c-desc' }, h('span', { class: 'desc' }, catMark(e.category_id, e.kind === 'transfer' ? 'swap' : 'card'), h('span', {}, h('strong', {}, e.description), e.installment_label && h('small', {}, ` parcela ${e.installment_label}`), ['pending', 'cancelled'].includes(e.status) && badge(e.status)))),
      h('td', { class: 'c-cat' }, catName(e.category_id) || KIND_LABEL[e.kind]), h('td', { class: 'c-acc' }, placeOf(e)), h('td', { class: 'c-val num' }, entryAmount(e)),
      h('td', { class: 'c-act' }, iconButton('edit', `Editar ${e.description}`, () => openEntry(e)), iconButton('trash', `Excluir ${e.description}`, guarded(() => remove(e)))))))));
  const pages = Math.ceil(count / SIZE);
  return [h('header', { class: 'page-head' }, h('h1', {}, title), custom ? h('p', { class: 'range-label' }, `${dateBR(f.from)} a ${dateBR(f.to)}`) : monthNav(ym, (mes) => set({ mes })), button('Exportar CSV', exportCsv, { iconName: 'download' })),
    filters,
    rows.length ? list : empty(filtered ? 'Nada encontrado com estes filtros' : `Nenhuma movimentação em ${monthName(ym).toLowerCase()}`, filtered ? 'Mude a busca ou limpe os filtros.' : 'Registre uma despesa ou receita para começar.', !filtered && button('Novo lançamento', () => openEntryForm(), { small: true })),
    count > 0 && h('nav', { class: 'pager', 'aria-label': 'Páginas' }, h('span', {}, `${count} ${count === 1 ? 'movimentação' : 'movimentações'}`), pages > 1 && [button('Anterior', () => go({ p: page }), { small: true, disabled: page === 0 }), h('span', {}, `Página ${page + 1} de ${pages}`), button('Próxima', () => go({ p: page + 2 }), { small: true, disabled: page + 1 >= pages })])];
}
const KIND_TYPES = ['income', 'expense', 'transfer', 'card_payment'];
