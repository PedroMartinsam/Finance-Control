import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { today, lastDay, dateBR, money, monthName, addMonths } from '../utils/format.js';
import { payables, settledBills, receivables, listRecurring, endRecurring } from '../services/bills.js';
import { getReport, getDashboard } from '../services/reports.js';
import { card, account } from '../services/store.js';
import { monthNav, catMark, amount, badge, table } from '../components/bits.js';
import { panel, empty, button, openForm, field, input, toast, FieldError } from '../components/ui.js';
import { rows, payableRow } from '../components/lists.js';
import { openEntry, openEntryForm } from '../components/entry-form.js';
import { openPay } from '../components/pay.js';
import { changed } from '../utils/events.js';

const FREQ = { weekly: 'toda semana', monthly: 'todo mês', yearly: 'todo ano' };
function endForm(r) {
  const from = input({ type: 'date', value: today() });
  openForm({ title: 'Encerrar recorrência', submitLabel: 'Encerrar', onSaved: changed, fields: [h('p', { class: 'form-lead' }, h('strong', {}, r.description), ` ${FREQ[r.frequency]}, ${money(r.amount)}`), field('A partir de', from, { hint: 'Lançamentos pendentes desta data em diante são excluídos. Os já pagos continuam no histórico.' })],
    submit: async () => { if (!from.value) throw new FieldError(from, 'Informe a data.'); const n = await endRecurring(r.id, from.value); return { toast: `Recorrência encerrada. ${n} lançamento${n === 1 ? '' : 's'} futuro${n === 1 ? '' : 's'} excluído${n === 1 ? '' : 's'}.` }; } });
}

export async function render({ params, title, go, nav }) {
  const now = today(), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes || '') ? params.mes : now.slice(0, 7), first = `${ym}-01`, last = lastDay(ym);
  const [due, settled, toReceive, recurring, next, dash] = await Promise.all([payables(null, last > now ? last : now), settledBills(first, last), receivables(last > now ? last : now), listRecurring(), getReport(now.slice(0, 7), addMonths(now.slice(0, 7), 5)), getDashboard(ym)]);
  const late = due.filter((p) => p.due_date < now), month = due.filter((p) => p.due_date >= now && p.due_date >= first && p.due_date <= last);
  const paid = settled.filter((t) => t.status === 'paid'), cancelled = settled.filter((t) => t.status === 'cancelled');
  const open = (p) => nav('cartoes', { cartao: p.card_id });
  const row = (t) => h('li', {}, h('button', { class: `row-item${t.status === 'cancelled' ? ' is-cancelled' : ''}`, type: 'button', onclick: () => openEntry(t) }, catMark(t.category_id), h('span', { class: 'row-main' }, h('strong', {}, t.description), h('small', {}, t.status === 'paid' ? `venceu em ${dateBR(t.due_date)}, paga em ${dateBR(t.paid_on)}` : `vencia em ${dateBR(t.due_date)}`)), h('span', { class: 'row-end' }, amount(t.effective_amount), badge(t.status, t.status === 'paid' ? 'Paga' : 'Cancelada'))));
  const activeRules = recurring.filter((r) => !r.end_date || r.end_date >= now);

  return [h('header', { class: 'page-head' }, h('h1', {}, title), monthNav(ym, (mes) => go({ mes })), button('Nova conta a pagar', () => openEntryForm({ pending: true }), { kind: 'is-primary', iconName: 'plus' })),
    h('dl', { class: 'figures panel' }, h('div', {}, h('dt', {}, 'A pagar no mês'), h('dd', {}, money(dash.to_pay.total)), h('small', {}, 'inclui faturas de cartão')), h('div', {}, h('dt', {}, 'Contas e faturas pagas'), h('dd', {}, money(dash.paid.total)), h('small', {}, 'neste mês, pela data do pagamento')), h('div', {}, h('dt', {}, 'Atrasadas'), h('dd', { class: late.length ? 'is-out' : '' }, money(dash.overdue.total)), h('small', {}, 'de qualquer mês'))),
    late.length > 0 && panel(['Atrasadas', badge('overdue', `${late.length}`)], rows(late.map((p) => payableRow(p, { onOpen: open })))),
    panel(`A vencer em ${monthName(ym).toLowerCase()}`, month.length ? rows(month.map((p) => payableRow(p, { onOpen: open }))) : empty('Nada a vencer neste mês', 'Aluguel, internet, faculdade: cadastre uma vez e escolha repetir todo mês.')),
    toReceive.length > 0 && panel('A receber', rows(toReceive.map((t) => h('li', { class: 'with-action' }, h('button', { class: 'row-item', type: 'button', onclick: () => openEntry(t) }, catMark(t.category_id), h('span', { class: 'row-main' }, h('strong', {}, t.description, t.recurring_id && icon('repeat', 'icon is-inline')), h('small', { class: t.competence_date < now ? 'is-out' : '' }, `${t.competence_date < now ? 'era previsto para' : 'previsto para'} ${dateBR(t.competence_date)}`)), h('span', { class: 'row-end' }, amount(t.amount, 'is-in'))), button('Receber', () => openPay(t, { income: true }), { small: true, 'aria-label': `Receber ${t.description}` }))))),
    (paid.length > 0 || cancelled.length > 0) && panel(`Pagas e canceladas com vencimento em ${monthName(ym).toLowerCase()}`, rows([...paid, ...cancelled].map(row))),
    panel('Próximos seis meses', h('p', { class: 'hint' }, 'Soma do que já está cadastrado: contas, recorrências, parcelas do cartão e receitas previstas.'),
      table(['Mês', { label: 'Receitas', num: true }, { label: 'Despesas', num: true }, { label: 'Resultado', num: true }], next.months.map((m) => [monthName(m.month.slice(0, 7), true), money(m.income), money(m.expense), amount(m.result, +m.result < 0 ? 'is-out' : '')]), 'Previsão dos próximos seis meses')),
    panel('Recorrências ativas', activeRules.length ? rows(activeRules.map((r) => h('li', { class: 'with-action' }, h('div', { class: 'row-item is-static' }, catMark(r.category_id), h('span', { class: 'row-main' }, h('strong', {}, r.description), h('small', {}, [FREQ[r.frequency], `desde ${dateBR(r.start_date)}`, r.end_date && `até ${dateBR(r.end_date)}`, card(r.card_id)?.name || account(r.account_id)?.name].filter(Boolean).join(', '))), h('span', { class: 'row-end' }, amount(r.amount, r.kind === 'income' ? 'is-in' : ''))), button('Encerrar', () => endForm(r), { small: true, kind: 'is-quiet', 'aria-label': `Encerrar ${r.description}` }))))
      : empty('Nenhuma recorrência', 'Ao criar um lançamento, abra Mais opções e escolha Repetir.')),
    h('p', { class: 'hint' }, 'Para mudar o valor de uma recorrência, abra o próximo vencimento e escolha “Esta e as próximas”.')];
}
