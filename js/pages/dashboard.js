import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { today, monthName, money, dateBR } from '../utils/format.js';
import { getDashboard } from '../services/reports.js';
import { monthNav, amount, catName, meter } from '../components/bits.js';
import { panel, empty, button } from '../components/ui.js';
import { incomeVsExpense, byCategory } from '../components/charts.js';
import { rows, entryRow, payableRow } from '../components/lists.js';
import { openEntryForm } from '../components/entry-form.js';
import { openAccountForm } from '../components/account-form.js';

/** Barra do mês: a largura toda é o que entra; os trechos mostram para onde já está indo. */
function monthFlow(d) {
  const income = +d.income.total, spent = +d.expense.total, full = Math.max(income, spent);
  const parts = [['Já saiu da conta', d.expense.paid, 'paid'], ['No cartão', d.expense.card, 'card'], ['Pendentes', d.expense.pending, 'pending'], [+d.result >= 0 ? 'Sobra' : '', Math.max(0, +d.result), 'left']];
  return h('div', { class: 'flow' },
    full > 0 && h('div', { class: 'flow-bar', 'aria-hidden': 'true' }, parts.filter(([, v]) => v > 0).map(([, v, k]) => h('span', { class: `flow-${k}`, vars: { '--w': `${(v / full) * 100}%` } }))),
    h('ul', { class: 'flow-key' }, parts.slice(0, 3).map(([label, v, k]) => h('li', {}, h('i', { class: `flow-${k}` }), label, ' ', h('b', {}, money(v))))));
}

export async function render({ params, go, nav }) {
  const ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes || '') ? params.mes : today().slice(0, 7);
  const d = await getDashboard(ym);
  const head = h('header', { class: 'page-head' }, h('h1', {}, 'Painel'), monthNav(ym, (mes) => go({ mes })));
  if (!d.accounts_count) return [head, empty('Comece pela sua conta principal', 'Informe onde seu dinheiro está hoje. Depois disso, cada despesa leva poucos segundos.', button('Criar conta', () => openAccountForm(null, { first: true }), { kind: 'is-primary' }))];

  const cats = d.by_category.filter((c) => c.amount > 0), rest = cats.slice(6).reduce((s, c) => s + Math.round(c.amount * 100), 0) / 100;
  const catRows = cats.slice(0, 6).map((c) => ({ name: catName(c.category_id), amount: c.amount }));
  if (rest) catRows.push({ name: 'Outras', amount: rest });
  const ratio = d.budget ? d.expense.total / d.budget : 0;

  return [head,
    d.overdue.count > 0 && h('a', { class: 'notice is-late', href: '#/contas' }, icon('alert'), h('span', {}, `${d.overdue.count} ${d.overdue.count === 1 ? 'conta atrasada' : 'contas atrasadas'}, ${money(d.overdue.total)} no total`), h('b', {}, 'Ver contas')),
    h('section', { class: 'panel hero' },
      h('div', { class: 'hero-balance' }, h('h2', {}, d.is_past ? `Saldo em ${dateBR(d.balance_date)}` : 'Saldo total disponível'), h('p', { class: `big ${+d.balance < 0 ? 'is-out' : ''}` }, money(d.balance)),
        d.forecast !== null && h('p', { class: 'sub' }, `Previsto para o fim de ${monthName(ym).split(' ')[0].toLowerCase()}: `, h('b', { class: +d.forecast < 0 ? 'is-out' : '' }, money(d.forecast))), +d.reserved !== 0 && h('p', { class: 'sub' }, 'Em reservas: ', h('b', {}, money(d.reserved)))),
      h('div', { class: 'hero-month' },
        h('dl', { class: 'figures' },
          h('div', {}, h('dt', {}, 'Receitas'), h('dd', {}, amount(d.income.total, 'is-in')), h('small', {}, +d.income.pending ? `${money(d.income.pending)} a receber` : +d.income.total ? 'tudo recebido' : 'nada registrado')),
          h('div', {}, h('dt', {}, 'Despesas'), h('dd', {}, amount(d.expense.total, 'is-out')), h('small', {}, 'pagas, pendentes e cartão')),
          h('div', {}, h('dt', {}, 'Saldo restante do mês'), h('dd', {}, amount(d.result, +d.result < 0 ? 'is-out' : '')), h('small', {}, 'receitas menos despesas'))),
        monthFlow(d),
        d.budget && h('div', { class: 'budget' }, h('div', { class: 'between' }, h('span', {}, ratio >= 1 ? 'Limite mensal ultrapassado' : ratio >= 0.8 ? 'Perto do limite mensal' : 'Limite mensal'), h('span', {}, `${money(d.expense.total)} de ${money(d.budget)}`)), meter(ratio, 'Uso do limite mensal', ratio >= 1 ? 'is-late' : ratio >= 0.8 ? 'is-wait' : '')))),
    h('div', { class: 'grid-2' },
      panel(['Próximas contas', h('a', { href: `#/contas?mes=${ym}` }, 'Ver todas')],
        h('dl', { class: 'mini' }, h('div', {}, h('dt', {}, 'A pagar no mês'), h('dd', {}, money(d.to_pay.total))), h('div', {}, h('dt', {}, 'Contas e faturas pagas'), h('dd', {}, money(d.paid.total)))),
        d.upcoming.length ? rows(d.upcoming.map((p) => payableRow(p, { onOpen: () => nav('cartoes', { cartao: p.card_id }) }))) : empty('Nada vence nos próximos 30 dias', 'Cadastre aluguel, internet e outras contas para ser avisado aqui.', button('Adicionar conta a pagar', () => openEntryForm({ pending: true }), { small: true }))),
      panel(['Últimas movimentações', h('a', { href: `#/movimentacoes?mes=${ym}` }, 'Ver todas')],
        d.recent.length ? rows(d.recent.map((e) => entryRow(e))) : empty(ym > today().slice(0, 7) ? 'Este mês ainda não começou' : 'Nenhuma movimentação neste mês', ym > today().slice(0, 7) ? 'O que já está previsto aparece no Histórico.' : 'O que você registrar aparece aqui na hora.', button('Registrar despesa', () => openEntryForm(), { small: true })))),
    h('div', { class: 'grid-2' },
      panel('Receitas e despesas', d.by_month.some((m) => +m.income || +m.expense) ? incomeVsExpense(d.by_month.map((m) => monthName(m.month.slice(0, 7), true)), d.by_month.map((m) => m.income), d.by_month.map((m) => m.expense)) : empty('Sem dados nos últimos seis meses', 'O gráfico aparece com o primeiro lançamento.')),
      panel('Despesas por categoria', catRows.length ? byCategory(catRows) : empty('Sem despesas neste mês', 'As categorias aparecem quando houver gastos.')))];
}
