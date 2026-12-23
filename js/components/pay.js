import { h } from '../utils/dom.js';
import { openForm, field, input, moneyBox, select, FieldError, fail, toast } from './ui.js';
import { store, active, card, refresh } from '../services/store.js';
import { payTransaction, undoPayment } from '../services/bills.js';
import { payCard, listInvoices } from '../services/cards.js';
import { deleteTransaction } from '../services/transactions.js';
import { today, moneyInput, parseMoney, dateBR, newId } from '../utils/format.js';
import { changed } from '../utils/events.js';
import { money } from '../utils/format.js';

const accountOptions = (keep) => active(store.accounts, keep).map((a) => ({ value: a.id, label: `${a.name} (${money(a.balance)})` }));
function read(value, date) {
  const v = parseMoney(value.value);
  if (!v) throw new FieldError(value, 'Digite um valor maior que zero, como 8,50.');
  if (!date.value) throw new FieldError(date, 'Informe a data.');
  if (date.value > today()) throw new FieldError(date, 'A data não pode estar no futuro.');
  return v;
}

/** Confirma o pagamento de uma conta (ou o recebimento de uma receita prevista). */
export function openPay(item, { income = false } = {}) {
  const date = input({ type: 'date', value: today(), max: today() }), value = moneyBox(moneyInput(item.amount)), acc = select(accountOptions(item.account_id), item.account_id);
  openForm({ title: income ? 'Receber' : 'Pagar conta', submitLabel: income ? 'Marcar como recebida' : 'Marcar como paga', onSaved: changed,
    fields: [h('p', { class: 'form-lead' }, h('strong', {}, item.description), ` ${income ? 'prevista para' : 'vence em'} ${dateBR(item.due_date || item.competence_date)}`),
      field(income ? 'Valor recebido' : 'Valor pago', value, { hint: 'Inclua juros ou desconto, se houver.' }), field(income ? 'Entrou na conta' : 'Saiu da conta', acc), field('Data', date)],
    submit: async () => {
      await payTransaction(item.id, date.value, acc.value, read(value, date));
      return { toast: income ? 'Receita recebida.' : 'Conta paga.', action: { label: 'Desfazer', run: async () => { await undoPayment(item.id); await changed(); } } };
    } });
}

/** Pagamento de cartão: abate da fatura mais antiga para a mais nova e não vira despesa. */
let opening = false;
export async function openPayCard(cardId, suggested) {
  if (opening) return;                                             // clique duplo abre uma janela só
  opening = true;
  let owed;
  try {
    const seen = card(cardId).open_total;
    await refresh();
    owed = (await listInvoices(cardId)).find((i) => i.open_amount > 0);
    if (card(cardId).open_total !== seen) {                        // outro aparelho pagou ou lançou algo: mostra antes de cobrar
      document.dispatchEvent(new CustomEvent('data-changed'));
      toast('O saldo deste cartão mudou em outra aba ou aparelho. Confira os valores e toque em Pagar de novo.', { error: true });
      return;
    }
  } catch (e) { fail(e); return; } finally { opening = false; }
  const id = newId(), c = card(cardId);
  const date = input({ type: 'date', value: today(), max: today() }), value = moneyBox(moneyInput(suggested)), acc = select(accountOptions());
  openForm({ title: `Pagar ${c.name}`, submitLabel: 'Registrar pagamento', onSaved: changed,
    fields: [owed && h('p', { class: 'form-lead' }, 'O pagamento entra primeiro na fatura que vence em ', h('strong', {}, dateBR(owed.due_date)), `, com ${money(owed.open_amount)} em aberto.`),
      owed?.status === 'future' && h('p', { class: 'form-note' }, 'Esta fatura ainda é futura: você está adiantando o pagamento.'),
      field('Valor pago', value, { hint: 'Pode ser parcial. O que passar desta fatura abate da seguinte.' }), field('Saiu da conta', acc), field('Data', date),
      h('p', { class: 'hint' }, 'As compras já contaram como despesa. Este pagamento só reduz o saldo da conta e a dívida do cartão.')],
    submit: async () => {
      await payCard({ p_id: id, p_card_id: cardId, p_account_id: acc.value, p_amount: read(value, date), p_paid_on: date.value, p_expected_open: c.open_total });
      return { toast: 'Pagamento registrado.', action: { label: 'Desfazer', run: async () => { await deleteTransaction(id); await changed(); } } };
    } });
}
