import { h } from '../utils/dom.js';
import { today, money, moneyInput, parseMoney, monthName, addMonths, dateBR, newId, percent, toCents, fromCents } from '../utils/format.js';
import { listGoals, saveGoal, addToGoal, deleteGoal, saveBudget } from '../services/planning.js';
import { getReport, getDashboard } from '../services/reports.js';
import { monthNav, meter, table, amount, catName, delta } from '../components/bits.js';
import { panel, empty, button, openForm, field, input, moneyBox, FieldError, confirmDialog, toast, fail } from '../components/ui.js';
import { lineChart } from '../components/charts.js';
import { changed } from '../utils/events.js';

function openGoal(g) {
  const id = g?.id || newId(), name = input({ value: g?.name || '', maxlength: 60, placeholder: 'Ex.: Reserva de emergência' }), target = moneyBox(moneyInput(g?.target_amount)), current = moneyBox(moneyInput(g?.current_amount)), date = input({ type: 'date', value: g?.target_date || '' });
  const f = openForm({ title: g ? 'Editar meta' : 'Nova meta', submitLabel: 'Salvar meta', onSaved: changed,
    fields: [field('Objetivo', name), h('div', { class: 'row' }, field('Quanto quer guardar', target), field('Quanto já tem', current)), field('Até quando (opcional)', date), h('p', { class: 'hint' }, 'A meta marca o progresso. O dinheiro continua nas suas contas e não é somado duas vezes.')],
    extra: g && h('div', { class: 'foot-actions' }, h('button', { class: 'btn is-quiet is-danger-text', type: 'button', onclick: async () => { if (!await confirmDialog({ title: `Excluir “${g.name}”?`, text: 'O dinheiro das suas contas não muda.', confirm: 'Excluir', danger: true })) return; try { await deleteGoal(g.id); f.close(); toast('Meta excluída.'); await changed(); } catch (e) { fail(e); } } }, 'Excluir')),
    submit: async () => {
      if (!name.value.trim()) throw new FieldError(name, 'Dê um nome à meta.');
      const t = parseMoney(target.value); if (!t) throw new FieldError(target, 'Digite um valor maior que zero.');
      const c = current.value.trim() ? parseMoney(current.value, { allowZero: true }) : '0'; if (c === null) throw new FieldError(current, 'Digite um valor como 2.000,00.');
      await saveGoal(g, { ...(g ? {} : { id }), name: name.value.trim(), target_amount: t, current_amount: c, target_date: date.value || null });
      return { toast: 'Meta salva.' };
    } });
}
function openAdd(g) {
  const value = moneyBox('');
  openForm({ title: 'Atualizar progresso', submitLabel: 'Somar à meta', onSaved: changed, fields: [h('p', { class: 'form-lead' }, h('strong', {}, g.name), ` tem ${money(g.current_amount)}`), field('Quanto somar', value, { hint: 'Use o sinal de menos para retirar.' })],
    submit: async () => { const v = parseMoney(value.value, { allowNegative: true }); if (!v) throw new FieldError(value, 'Digite um valor.'); const total = toCents(g.current_amount) + (v.startsWith('-') ? -toCents(v.slice(1)) : toCents(v)); if (total < 0) throw new FieldError(value, 'A meta não pode ficar negativa.'); await addToGoal(g, fromCents(total)); return { toast: 'Progresso atualizado.' }; } });
}
function openBudget(ym, current) {
  const value = moneyBox(moneyInput(current));
  openForm({ title: 'Limite mensal de gastos', submitLabel: 'Salvar limite', onSaved: changed, fields: [field('Limite por mês', value, { hint: `Vale de ${monthName(ym).toLowerCase()} em diante, até você mudar. Deixe em branco para não ter limite.` })],
    submit: async () => { const v = value.value.trim() ? parseMoney(value.value) : null; if (value.value.trim() && !v) throw new FieldError(value, 'Digite um valor maior que zero.'); await saveBudget(`${ym}-01`, v); return { toast: v ? 'Limite salvo.' : 'Limite removido.' }; } });
}

export async function render({ params, title, go }) {
  const now = today().slice(0, 7), ym = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes || '') ? params.mes : now;
  const [goals, d, year, month] = await Promise.all([listGoals(), getDashboard(ym), getReport(addMonths(ym, -11), ym), getReport(ym, ym)]);
  const ratio = d.budget ? d.expense.total / d.budget : 0, left = d.budget - d.expense.total;
  const worth = year.months.filter((m) => m.networth !== null), active = year.months.filter((m) => +m.income || +m.expense), labels = worth.map((m) => monthName(m.month.slice(0, 7), true));
  const save = +month.totals.result, inc = +month.totals.income;
  return [h('header', { class: 'page-head' }, h('h1', {}, title), monthNav(ym, (mes) => go({ mes }))),
    h('div', { class: 'grid-2' },
      panel(['Limite mensal de gastos', button(d.budget ? 'Mudar limite' : 'Definir limite', () => openBudget(ym, d.budget), { small: true })],
        d.budget ? [h('p', { class: `big ${left < 0 ? 'is-out' : ''}` }, money(Math.abs(left))), h('p', { class: 'sub' }, left < 0 ? 'acima do limite' : 'ainda disponíveis para gastar'), meter(ratio, 'Uso do limite', ratio >= 1 ? 'is-late' : ratio >= 0.8 ? 'is-wait' : ''), h('p', { class: 'sub' }, `${money(d.expense.total)} de ${money(d.budget)} (${percent(ratio)})`)] : empty('Sem limite definido', 'Escolha quanto pretende gastar por mês e acompanhe aqui e no painel.')),
      panel('Economia do mês', h('p', { class: `big ${save < 0 ? 'is-out' : ''}` }, money(save)), h('p', { class: 'sub' }, inc > 0 ? `${percent(save / inc)} do que entrou` : 'Sem receitas neste mês'), h('p', { class: 'sub' }, 'Em relação ao mês anterior: ', delta(month.totals.result, month.previous.result, true)))),
    panel(['Metas', button('Nova meta', () => openGoal(), { small: true, iconName: 'plus' })],
      goals.length ? h('ul', { class: 'goals' }, goals.map((g) => { const r = g.current_amount / g.target_amount, rest = Math.max(0, g.target_amount - g.current_amount); return h('li', {}, h('div', { class: 'between' }, h('strong', {}, g.name), h('span', {}, percent(Math.min(1, Math.floor(r * 1000) / 1000)))), meter(r, `Progresso de ${g.name}`, 'is-ok'), h('div', { class: 'between' }, h('span', { class: 'sub' }, `${money(g.current_amount)} de ${money(g.target_amount)}. ${rest ? `Faltam ${money(rest)}` : 'Meta alcançada'}${g.target_date && rest ? ` até ${dateBR(g.target_date)}` : ''}.`), h('span', { class: 'button-row' }, button('Somar', () => openAdd(g), { small: true, 'aria-label': `Somar valor a ${g.name}` }), button('Editar', () => openGoal(g), { small: true, kind: 'is-quiet', 'aria-label': `Editar ${g.name}` })))); }))
        : empty('Nenhuma meta ainda', 'Exemplo: guardar R$ 10.000 para uma reserva. Você informa quanto já tem e vê quanto falta.')),
    panel('Evolução do patrimônio financeiro', h('p', { class: 'hint' }, 'Soma de todas as contas menos a dívida dos cartões. Uma compra parcelada pesa inteira aqui e mês a mês nas despesas.'), worth.length > 1 ? lineChart('Patrimônio financeiro', labels, 'Patrimônio', worth.map((m) => m.networth)) : worth.length ? h('p', { class: 'big' }, money(worth[0].networth)) : empty('Sem histórico', 'O patrimônio aparece a partir da data inicial das suas contas.')),
    h('div', { class: 'grid-2' },
      panel('Comparar meses', active.length ? table(['Mês', { label: 'Receitas', num: true }, { label: 'Despesas', num: true }, { label: 'Economia', num: true }], [...active].reverse().map((m) => [monthName(m.month.slice(0, 7), true), money(m.income), money(m.expense), amount(m.result, +m.result < 0 ? 'is-out' : '')]), 'Comparação dos últimos doze meses') : empty('Ainda não há meses para comparar', 'A comparação aparece com os primeiros lançamentos.')),
      panel('Categorias com maiores despesas', month.expense_categories.some((c) => +c.amount) ? table(['Categoria', { label: 'Neste mês', num: true }, { label: 'Mês anterior', num: true }], month.expense_categories.filter((c) => +c.amount).slice(0, 8).map((c) => [catName(c.category_id), money(c.amount), money(c.previous)]), 'Categorias com maiores despesas') : empty('Sem despesas neste mês', 'As categorias aparecem quando houver gastos.')))];
}
