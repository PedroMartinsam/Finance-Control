import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { dateBR, money, moneyInput, parseMoney, newId, today } from '../utils/format.js';
import { store } from '../services/store.js';
import { listInvoices, invoiceItems, cardPayments, saveCard, deleteCard, setInvoiceDates } from '../services/cards.js';
import { catMark, catName, amount, badge, meter, table } from '../components/bits.js';
import { panel, empty, button, iconButton, openForm, field, input, moneyBox, FieldError, confirmDialog, toast, fail } from '../components/ui.js';
import { rows } from '../components/lists.js';
import { openEntry, openEntryForm } from '../components/entry-form.js';
import { openPayCard } from '../components/pay.js';
import { changed } from '../utils/events.js';

function openCardForm(c) {
  const id = c?.id || newId(), name = input({ value: c?.name || '', maxlength: 60, placeholder: 'Ex.: Cartão principal' }), limit = moneyBox(moneyInput(c?.credit_limit));
  const day = (v) => input({ type: 'number', inputmode: 'numeric', min: 1, max: 31, value: v || '' }), closing = day(c?.closing_day), due = day(c?.due_day);
  const send = (archived) => saveCard({ p_id: id, p_name: name.value, p_limit: parseMoney(limit.value, { allowZero: true }), p_closing_day: Number(closing.value), p_due_day: Number(due.value), p_archived: archived, p_updated_at: c?.updated_at || null });
  const form = openForm({ title: c ? 'Editar cartão' : 'Novo cartão', submitLabel: 'Salvar cartão', onSaved: changed,
    fields: [field('Nome', name), field('Limite total', limit), h('div', { class: 'row' }, field('Dia de fechamento', closing), field('Dia de vencimento', due)), h('p', { class: 'hint' }, c ? 'Mudar os dias vale para as faturas seguintes à atual. As antigas não mudam.' : 'Os dois dias estão na fatura do banco. Compras feitas no dia do fechamento vão para a próxima fatura.')],
    extra: c && h('div', { class: 'foot-actions' }, h('button', { class: 'btn is-quiet is-danger-text', type: 'button', onclick: async () => {
      if (!await confirmDialog({ title: `Excluir ${c.name}?`, text: 'Só é possível excluir um cartão sem compras. Se houver, arquive.', confirm: 'Excluir', danger: true })) return;
      try { await deleteCard(c.id); form.close(); toast('Cartão excluído.'); await changed(); } catch (e) { fail(e); }
    } }, 'Excluir'), button(c.archived_at ? 'Reativar' : 'Arquivar', async () => {
      if (!c.archived_at && !await confirmDialog({ title: `Arquivar ${c.name}?`, text: 'Ele sai das opções de compra e as assinaturas nele são encerradas. Faturas e histórico continuam.', confirm: 'Arquivar' })) return;
      try { await saveCard({ p_id: id, p_name: c.name, p_limit: c.credit_limit, p_closing_day: c.closing_day, p_due_day: c.due_day, p_archived: !c.archived_at, p_updated_at: c.updated_at }); form.close(); toast(c.archived_at ? 'Cartão reativado.' : 'Cartão arquivado.'); await changed(); } catch (e) { fail(e); }
    }, { kind: 'is-quiet' })),
    submit: async () => {
      if (!name.value.trim()) throw new FieldError(name, 'Dê um nome ao cartão.');
      if (parseMoney(limit.value, { allowZero: true }) === null) throw new FieldError(limit, 'Digite o limite, como 5.000,00.');
      for (const x of [closing, due]) if (!(Number.isInteger(Number(x.value)) && x.value >= 1 && x.value <= 31)) throw new FieldError(x, 'Informe um dia de 1 a 31.');
      await send(!!c?.archived_at); return { toast: 'Cartão salvo.' };
    } });
}
function openDates(i) {
  const closing = input({ type: 'date', value: i.closing_date }), due = input({ type: 'date', value: i.due_date });
  openForm({ title: 'Datas da fatura', submitLabel: 'Salvar datas', onSaved: changed, fields: [field('Fechamento', closing), field('Vencimento', due), h('p', { class: 'hint' }, 'Use quando o banco mudar a data de um mês. As compras já lançadas não mudam de fatura.')],
    submit: async () => { if (!closing.value) throw new FieldError(closing, 'Informe a data.'); if (!due.value) throw new FieldError(due, 'Informe a data.'); await setInvoiceDates(i.id, closing.value, due.value); return { toast: 'Datas atualizadas.' }; } });
}

export async function render({ params, title, go }) {
  const list = store.cards.filter((c) => !c.archived_at || +c.open_total > 0 || c.id === params.cartao), archived = store.cards.filter((c) => !list.includes(c));
  const head = h('header', { class: 'page-head' }, h('h1', {}, title), button('Novo cartão', () => openCardForm(), { iconName: 'plus' }));
  const archivedPanel = archived.length > 0 && panel('Arquivados', rows(archived.map((c) => h('li', {}, h('button', { class: 'row-item', type: 'button', onclick: () => go({ cartao: c.id, fatura: '' }) }, h('span', { class: 'row-main' }, h('strong', {}, c.name)))))));
  if (!list.length) return [head, empty('Nenhum cartão cadastrado', 'Com o cartão aqui, cada compra entra como despesa uma vez só, e o pagamento da fatura não conta de novo.', button('Cadastrar cartão', () => openCardForm(), { kind: 'is-primary' })), archivedPanel];

  const c = list.find((x) => x.id === params.cartao) || list[0];
  const [invoices, payments] = await Promise.all([listInvoices(c.id), cardPayments(c.id)]);
  const inv = invoices.find((i) => i.id === params.fatura) || invoices.find((i) => i.status === 'overdue') || invoices.find((i) => +i.open_amount > 0 && i.status !== 'future') || invoices.find((i) => i.status === 'open') || invoices.at(-1);
  const items = inv ? await invoiceItems(inv.id) : [], at = invoices.indexOf(inv);
  const used = c.credit_limit > 0 ? 1 - c.available_limit / c.credit_limit : 1;
  const upcoming = invoices.filter((i) => i.closing_date > today() && +i.total !== 0);

  const cardTabs = h('div', { class: 'card-tabs' }, list.map((x) => h('button', { class: 'card-tab', type: 'button', 'aria-pressed': String(x.id === c.id), onclick: () => go({ cartao: x.id, fatura: '' }) }, h('strong', {}, x.name, x.archived_at && ' (arquivado)'), h('span', {}, `${money(x.available_limit)} livres`))));
  const summary = panel([c.name, h('span', { class: 'actions' }, iconButton('edit', `Editar ${c.name}`, () => openCardForm(c)))],
    h('dl', { class: 'figures' }, h('div', {}, h('dt', {}, 'Limite disponível'), h('dd', { class: +c.available_limit < 0 ? 'is-out' : '' }, money(c.available_limit)), h('small', {}, `de ${money(c.credit_limit)}`)), h('div', {}, h('dt', {}, 'Dívida atual'), h('dd', {}, money(c.debt)), h('small', {}, 'com parcelas futuras')), h('div', {}, h('dt', {}, 'Fecha e vence'), h('dd', {}, `Dias ${c.closing_day} e ${c.due_day}`))),
    meter(used, 'Limite usado', used >= 1 ? 'is-late' : used >= 0.8 ? 'is-wait' : ''),
    !c.archived_at && h('div', { class: 'button-row' }, button('Lançar compra', () => openEntryForm({ cardId: c.id }), { kind: 'is-primary', iconName: 'plus' }), +c.open_total > 0 && button('Pagar cartão', () => openPayCard(c.id, (invoices.find((i) => +i.open_amount > 0) || {}).open_amount)), button('Registrar dívida anterior', () => openEntryForm({ cardId: c.id, opening: true }), { kind: 'is-quiet' })));

  const invoicePanel = inv && panel([`Fatura que vence em ${dateBR(inv.due_date)}`, h('span', { class: 'actions' }, iconButton('left', 'Fatura anterior', () => go({ cartao: c.id, fatura: invoices[at - 1].id }), { disabled: at <= 0 }), iconButton('right', 'Próxima fatura', () => go({ cartao: c.id, fatura: invoices[at + 1].id }), { disabled: at >= invoices.length - 1 }))],
    h('div', { class: 'invoice-head' }, h('p', { class: 'big' }, money(inv.total)), badge(inv.status), h('p', { class: 'sub' }, `Fecha em ${dateBR(inv.closing_date)}. `, +inv.settled_amount !== 0 && +inv.total > 0 && `Pago ${money(inv.settled_amount)}. `, +inv.open_amount > 0 && `Falta ${money(inv.open_amount)}.`),
      h('div', { class: 'button-row' }, +inv.open_amount > 0 && button('Pagar', () => openPayCard(c.id, inv.open_amount)), button('Ajustar datas', () => openDates(inv), { kind: 'is-quiet' }))),
    items.length ? rows(items.map((i) => h('li', {}, h('button', { class: 'row-item', type: 'button', onclick: () => openEntry({ source: 'installment', purchase_id: i.purchase_id }) }, catMark(i.purchase.category_id, 'card'), h('span', { class: 'row-main' }, h('strong', {}, i.purchase.description, i.purchase.recurring_id && icon('repeat', 'icon is-inline')), h('small', {}, [catName(i.purchase.category_id) || 'Dívida anterior', dateBR(i.purchase.purchase_date), i.purchase.installments_total > 1 && `parcela ${i.number} de ${i.purchase.installments_total}`].filter(Boolean).join(', '))), h('span', { class: 'row-end' }, amount(Math.abs(i.amount), +i.amount < 0 ? 'is-in' : '', +i.amount < 0 ? '+ ' : ''))))))
      : empty('Nenhuma compra nesta fatura', 'As compras aparecem aqui conforme a data de fechamento.'));

  return [head, cardTabs, summary, invoicePanel,
    h('div', { class: 'grid-2' }, panel('Faturas futuras', upcoming.length ? table(['Vencimento', { label: 'Valor', num: true }], upcoming.map((i) => [h('button', { class: 'btn-link', type: 'button', onclick: () => go({ cartao: c.id, fatura: i.id }) }, dateBR(i.due_date)), money(i.total)]), 'Faturas futuras') : empty('Nenhuma parcela futura', 'Compras parceladas aparecem mês a mês aqui.')),
      panel('Pagamentos', payments.length ? rows(payments.slice(0, 12).map((t) => h('li', {}, h('button', { class: 'row-item', type: 'button', onclick: () => openEntry({ source: 'transaction', id: t.id }) }, h('span', { class: 'row-main' }, h('strong', {}, dateBR(t.paid_on)), h('small', {}, store.accounts.find((a) => a.id === t.account_id)?.name)), h('span', { class: 'row-end' }, amount(t.amount)))))) : empty('Nenhum pagamento registrado', 'Ao pagar, o valor abate da fatura mais antiga primeiro.'))),
    archivedPanel];
}
