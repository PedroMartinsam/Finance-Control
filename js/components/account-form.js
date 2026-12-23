import { h } from '../utils/dom.js';
import { openForm, field, input, moneyBox, select, checkbox, FieldError } from './ui.js';
import { saveAccount, refresh } from '../services/store.js';
import { newId, today, dateBR, moneyInput, parseMoney } from '../utils/format.js';
import { changed } from '../utils/events.js';

export const ACCOUNT_TYPES = [{ value: 'checking', label: 'Conta corrente' }, { value: 'savings', label: 'Poupança' }, { value: 'cash', label: 'Dinheiro' }, { value: 'investment', label: 'Investimento' }, { value: 'other', label: 'Outra' }];

export function openAccountForm(a, { first = false, onSaved } = {}) {
  const id = newId(), name = input({ value: a?.name || (first ? 'Conta principal' : ''), maxlength: 60 }), type = select(ACCOUNT_TYPES, a?.type || 'checking');
  const balance = moneyBox(a ? moneyInput(a.opening_balance) : '', { placeholder: '0,00' }), date = input({ type: 'date', value: a?.opening_date || today(), max: today() });
  const balanceField = field('Saldo', balance, { hint: ' ' }), label = balanceField.querySelector('label'), hint = balanceField.querySelector('.hint');
  // o saldo pedido precisa ser o do dia escolhido, senão gastos antigos seriam descontados duas vezes
  const paint = () => {
    const now = !a && date.value === today();       // ao editar, o campo é sempre o saldo inicial, não o atual
    label.textContent = now ? 'Quanto há nesta conta agora' : `Saldo no início do dia ${dateBR(date.value)}`;
    hint.textContent = `${now ? 'Lance só o que acontecer daqui para a frente. Para incluir dias anteriores, mude a data acima e informe o saldo daquele dia.' : 'O que você lançar desse dia em diante é somado ou descontado deste valor.'} Use o sinal de menos se estiver negativo.`;
  };
  date.addEventListener('change', paint); paint();
  const available = checkbox('Somar no saldo disponível', a ? a.is_available : true);
  if (!a) type.addEventListener('change', () => { available.box.checked = !['savings', 'investment'].includes(type.value); });
  openForm({ title: first ? 'Crie sua primeira conta' : a ? 'Editar conta' : 'Nova conta', submitLabel: 'Salvar conta',
    onSaved: async () => { await changed(); onSaved?.(); },
    fields: [first && h('p', { class: 'form-lead' }, 'Toda movimentação sai de uma conta ou entra nela. Comece pelo saldo que o aplicativo do banco mostra agora.'),
      field('Nome', name), h('div', { class: 'row' }, field('Tipo', type), field('Começar em', date, { hint: 'Lançamentos pagos antes desta data não são aceitos.' })), balanceField, available.el,
      h('p', { class: 'hint' }, 'Desmarque para reserva e investimentos: continuam no patrimônio, fora do dinheiro do dia a dia.')],
    submit: async () => {
      if (!name.value.trim()) throw new FieldError(name, 'Dê um nome à conta.');
      const v = balance.value.trim() === '' ? '0' : parseMoney(balance.value, { allowNegative: true, allowZero: true });
      if (v === null) throw new FieldError(balance, 'Digite um valor como 1.234,56.');
      if (!date.value || date.value > today()) throw new FieldError(date, 'Informe uma data até hoje.');
      await saveAccount(a, { ...(a ? {} : { id }), name: name.value.trim(), type: type.value, opening_balance: v, opening_date: date.value, is_available: available.box.checked });
      await refresh().catch(() => {});              // quem abrir o formulário em seguida já encontra a conta
      return { toast: 'Conta salva.' };
    } });
}
