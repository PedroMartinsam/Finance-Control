import { h } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { dateBR, relativeDue, today, money } from '../utils/format.js';
import { catMark, catName, entryAmount, KIND_LABEL, badge, amount } from './bits.js';
import { button } from './ui.js';
import { placeOf } from '../services/store.js';
import { openEntry } from './entry-form.js';
import { openPay, openPayCard } from './pay.js';

const FALLBACK = { card_payment: 'card', transfer: 'swap', card_opening: 'card' };
/** Linha de movimentação: a linha toda abre a edição. */
export function entryRow(e, { showDate = true } = {}) {
  const meta = [catName(e.category_id) || KIND_LABEL[e.kind], placeOf(e), e.installment_label && `parcela ${e.installment_label}`].filter(Boolean).join(', ');
  return h('li', {}, h('button', { class: `row-item${e.status === 'cancelled' ? ' is-cancelled' : ''}`, type: 'button', onclick: () => openEntry(e) },
    catMark(e.category_id, FALLBACK[e.kind]), h('span', { class: 'row-main' }, h('strong', {}, e.description, e.recurring_id && icon('repeat', 'icon is-inline')), h('small', {}, meta)),
    h('span', { class: 'row-end' }, entryAmount(e), e.status === 'pending' ? badge('pending') : e.status === 'cancelled' ? badge('cancelled') : showDate && h('small', {}, dateBR(e.date)))));
}

/** Conta em aberto ou fatura, com botão de pagar. */
export function payableRow(p, { onOpen } = {}) {
  const invoice = p.source === 'invoice', late = p.due_date < today();
  const main = [invoice ? h('span', { class: 'cat-mark', vars: { '--cat': '#9aa3a5' } }, icon('card')) : catMark(p.category_id),
    h('span', { class: 'row-main' }, h('strong', {}, p.description, p.recurring_id && icon('repeat', 'icon is-inline')), h('small', { class: late ? 'is-out' : '' }, `${dateBR(p.due_date)}, ${relativeDue(p.due_date)}`)), h('span', { class: 'row-end' }, amount(p.amount))];
  return h('li', { class: 'with-action' }, h('button', { class: 'row-item', type: 'button', onclick: () => (invoice ? onOpen?.(p) : openEntry(p)) }, main),
    button('Pagar', () => (invoice ? openPayCard(p.card_id, p.amount) : openPay(p)), { small: true, 'aria-label': `Pagar ${p.description}, ${money(p.amount)}` }));
}
export const rows = (items) => h('ul', { class: 'rows' }, items);
