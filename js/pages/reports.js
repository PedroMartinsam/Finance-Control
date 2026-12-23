import { h } from '../utils/dom.js';
import { today, money, monthName, dateBR, addMonths } from '../utils/format.js';
import { getReport } from '../services/reports.js';
import { monthNav, table, amount, catName, delta } from '../components/bits.js';
import { panel, empty, button, segmented, iconButton, toast } from '../components/ui.js';
import { incomeVsExpense, byCategory, lineChart } from '../components/charts.js';
import { toCSV, download } from '../utils/csv.js';

const n = (v) => (v === null || v === undefined ? '' : Number(v));
function exportCsv(r, name, months) {
  download(`relatorio_${name}.csv`, toCSV([
    ['Resumo', 'Valor', 'Período anterior'], ['Receitas', n(r.totals.income), n(r.previous.income)], ['Despesas', n(r.totals.expense), n(r.previous.expense)], ['Resultado', n(r.totals.result), n(r.previous.result)], [],
    ['Mês', 'Receitas', 'Despesas', 'Resultado', 'Saldo no fim', 'Patrimônio no fim'], ...months.map((m) => [monthName(m.month.slice(0, 7)), n(m.income), n(m.expense), n(m.result), n(m.balance), n(m.networth)]), [],
    ['Despesas por categoria', 'Valor', 'Período anterior'], ...r.expense_categories.map((c) => [catName(c.category_id), n(c.amount ?? 0), n(c.previous ?? 0)]), [],
    ['Receitas por categoria', 'Valor'], ...r.income_categories.map((c) => [catName(c.category_id), n(c.amount)]), [],
    ['Maiores despesas', 'Data', 'Categoria', 'Valor'], ...r.top.map((t) => [t.description + (t.installment_label ? ` (parcela ${t.installment_label.replace('/', ' de ')})` : ''), dateBR(t.date), catName(t.category_id), n(t.expense_amount)])]));
  toast('Relatório exportado.');
}

export async function render({ params, title, go }) {
  const now = today().slice(0, 7), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes || '') ? params.mes : now, yearly = params.tipo === 'ano', y = Number(ym.slice(0, 4));
  const [r, trend] = await Promise.all([yearly ? getReport(`${y}-01`, `${y}-12`) : getReport(ym, ym), yearly ? null : getReport(addMonths(ym, -5), ym)]);
  const months = (trend || r).months, labels = (list) => list.map((m) => monthName(m.month.slice(0, 7), true)), bal = months.filter((m) => m.balance !== null);
  const cats = r.expense_categories.filter((c) => +c.amount || +c.previous), positive = cats.filter((c) => c.amount > 0), period = yearly ? `ano de ${y}` : monthName(ym).toLowerCase(), before = yearly ? 'ano anterior' : 'mês anterior';
  const kind = segmented('Período do relatório', [{ value: 'mes', label: 'Mensal' }, { value: 'ano', label: 'Anual' }], yearly ? 'ano' : 'mes', (v) => go({ tipo: v === 'ano' ? 'ano' : '', mes: ym }));
  const nav = yearly ? h('div', { class: 'month-nav' }, iconButton('left', 'Ano anterior', () => go({ mes: `${y - 1}-${ym.slice(5)}` })), h('strong', {}, y), iconButton('right', 'Próximo ano', () => go({ mes: `${y + 1}-${ym.slice(5)}` > addMonths(now, 12) ? addMonths(now, 12) : `${y + 1}-${ym.slice(5)}` }), { disabled: y >= Number(addMonths(now, 12).slice(0, 4)) })) : monthNav(ym, (mes) => go({ mes }));
  const any = +r.totals.income || +r.totals.expense || r.expense_categories.some((c) => +c.amount);
  return [h('header', { class: 'page-head' }, h('h1', {}, title), kind.el, nav, button('Exportar CSV', () => exportCsv(r, yearly ? y : ym, r.months), { iconName: 'download' })),
    h('dl', { class: 'figures panel' }, [['Receitas', 'income', true, 'is-in'], ['Despesas', 'expense', false, 'is-out'], ['Resultado', 'result', true, +r.totals.result < 0 ? 'is-out' : '']].map(([label, k, up, tone]) => h('div', {}, h('dt', {}, `${label} do ${yearly ? 'ano' : 'mês'}`), h('dd', {}, amount(r.totals[k], tone)), h('small', {}, delta(r.totals[k], r.previous[k], up), +r.previous[k] ? ` em relação ao ${before}` : '')))),
    !any && empty(`Nada registrado em ${period}`, 'Escolha outro período ou registre movimentações.'),
    h('div', { class: 'grid-2' },
      panel(yearly ? 'Mês a mês' : 'Últimos seis meses', months.some((m) => +m.income || +m.expense) ? incomeVsExpense(labels(months), months.map((m) => m.income), months.map((m) => m.expense)) : empty('Sem dados', 'O gráfico aparece com o primeiro lançamento.')),
      panel('Evolução do saldo', h('p', { class: 'hint' }, 'Todas as contas somadas, no fim de cada mês.'), bal.length > 1 ? lineChart('Saldo no fim do mês', labels(bal), 'Saldo', bal.map((m) => m.balance)) : bal.length ? h('p', { class: 'big' }, money(bal[0].balance)) : empty('Sem saldo neste período', 'O saldo existe a partir da data inicial das contas e até hoje.'))),
    h('div', { class: 'grid-2' },
      panel('Gastos por categoria', cats.length ? [positive.length > 0 && byCategory(positive.slice(0, 8).map((c) => ({ name: catName(c.category_id), amount: c.amount }))), table(['Categoria', { label: 'Valor', num: true }, { label: before[0].toUpperCase() + before.slice(1), num: true }], cats.map((c) => [catName(c.category_id), money(c.amount), money(c.previous)]), 'Gastos por categoria')] : empty('Sem despesas no período', 'Nada a mostrar.')),
      panel('Maiores despesas', r.top.length ? table(['Descrição', 'Data', { label: 'Valor', num: true }], r.top.map((t) => [h('span', {}, t.description, t.installment_label && h('small', {}, ` parcela ${t.installment_label}`)), dateBR(t.date), money(t.expense_amount)]), 'Maiores despesas') : empty('Sem despesas no período', 'Nada a mostrar.'))),
    yearly && any && panel('Resultado por mês', table(['Mês', { label: 'Receitas', num: true }, { label: 'Despesas', num: true }, { label: 'Resultado', num: true }, { label: 'Saldo no fim', num: true }], r.months.map((m) => [monthName(m.month.slice(0, 7), true), money(m.income), money(m.expense), amount(m.result, +m.result < 0 ? 'is-out' : ''), m.balance === null ? '—' : money(m.balance)]), 'Resultado por mês')),
    h('p', { class: 'hint' }, 'Despesas incluem contas pendentes e parcelas do cartão no mês a que pertencem. Transferências e pagamentos de fatura não entram.')];
}
