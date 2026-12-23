// Pequenas peças repetidas nas telas: valores, situação, linha de categoria, seletor de mês, barra de progresso.
import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { money, addMonths, monthName, MONTH_NAMES, today } from '../utils/format.js';
import { iconButton } from './ui.js';
import { category } from '../services/store.js';

export const amount = (value, tone = '', sign = '') => h('span', { class: `amount ${tone}` }, `${sign}${money(value)}`);
const KIND = { income: ['is-in', '+ '], expense: ['is-out', '− '], card_purchase: ['is-out', '− '], card_refund: ['is-in', '+ '], transfer: ['', ''], card_payment: ['', ''], card_opening: ['', ''] };
export const entryAmount = (e) => amount(e.amount, KIND[e.kind][0], KIND[e.kind][1]);
export const KIND_LABEL = { income: 'Receita', expense: 'Despesa', transfer: 'Transferência', card_payment: 'Pagamento de cartão', card_purchase: 'Compra no cartão', card_refund: 'Estorno no cartão', card_opening: 'Dívida anterior' };
export const METHOD_LABEL = { pix: 'Pix', debit: 'Débito', cash: 'Dinheiro', boleto: 'Boleto', bank_transfer: 'Transferência bancária', other: 'Outra', credit: 'Cartão de crédito' };
const STATUS = { pending: ['Pendente', 'is-wait', 'calendar'], paid: ['Pago', 'is-ok', 'check'], overdue: ['Atrasado', 'is-late', 'alert'], cancelled: ['Cancelado', 'is-off', 'ban'],
  open: ['Aberta', 'is-wait', 'calendar'], future: ['Futura', 'is-off', 'calendar'], closed: ['Fechada', 'is-wait', 'calendar'], partial: ['Paga em parte', 'is-wait', 'percent'] };
export function badge(status, label) { const [text, cls, ic] = STATUS[status]; return h('span', { class: `badge ${cls}` }, icon(ic), label || text); }

export function catMark(id, fallback = 'swap') {
  const c = category(id);
  return h('span', { class: 'cat-mark', vars: { '--cat': c?.color || '#9aa3a5' } }, icon(c?.icon || fallback));
}
export const catName = (id) => category(id)?.name || '';

export function meter(ratio, label, tone = '') {
  const pct = Math.max(0, Math.min(1, ratio || 0)) * 100;
  return h('div', { class: `meter ${tone}`, role: 'progressbar', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct) }, h('span', { vars: { '--w': `${pct}%` } }));
}

/** Seletor de mês e ano, com setas. max em meses à frente. */
export function monthNav(value, onchange, { ahead = 12 } = {}) {
  const [y, m] = value.split('-').map(Number), now = today().slice(0, 7), limit = addMonths(now, ahead);
  const go = (v) => onchange(v > limit ? limit : v);
  const years = []; for (let i = Math.min(2015, y); i <= Number(limit.slice(0, 4)); i++) years.push(i);
  const month = h('select', { 'aria-label': 'Mês', onchange: () => go(`${year.value}-${month.value}`) }, MONTH_NAMES.map((n, i) => h('option', { value: String(i + 1).padStart(2, '0') }, n[0].toUpperCase() + n.slice(1))));
  const year = h('select', { 'aria-label': 'Ano', onchange: () => go(`${year.value}-${month.value}`) }, years.reverse().map((n) => h('option', { value: n }, n)));
  month.value = String(m).padStart(2, '0'); year.value = y;
  return h('div', { class: 'month-nav', role: 'group', 'aria-label': `Período: ${monthName(value)}` },
    iconButton('left', 'Mês anterior', () => go(addMonths(value, -1))), month, year,
    iconButton('right', 'Próximo mês', () => go(addMonths(value, 1)), { disabled: value >= limit }),
    value !== now && h('button', { class: 'btn is-small is-quiet', type: 'button', onclick: () => go(now) }, 'Mês atual'));
}

export function delta(current, previous, goodWhenUp) {
  const diff = Number(current) - Number(previous);
  if (!Number(previous)) return h('span', { class: 'delta' }, 'sem base de comparação');
  const pct = diff / Math.abs(previous), good = diff === 0 ? '' : (diff > 0) === goodWhenUp ? 'is-in' : 'is-out';
  return h('span', { class: `delta ${good}` }, `${diff > 0 ? '+' : ''}${money(diff)} (${diff > 0 ? '+' : ''}${Math.round(pct * 100)}%)`.replace('(-', '(−'));
}

export function table(headers, rows, caption) {
  return h('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': caption }, h('table', {}, h('caption', { class: 'sr-only' }, caption),
    h('thead', {}, h('tr', {}, headers.map((x) => h('th', { scope: 'col', class: x.num ? 'num' : '' }, x.label ?? x)))),
    h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h(i ? 'td' : 'th', { scope: i ? null : 'row', class: headers[i].num ? 'num' : '' }, c)))))));
}
