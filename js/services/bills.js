import { db, run, rpc, fetchAll } from './api.js';

export const payTransaction = (id, paidOn, accountId, amount) => rpc('pay_transaction', { p_id: id, p_paid_on: paidOn, p_account_id: accountId, p_amount: amount });
export const undoPayment = (id) => rpc('undo_payment', { p_id: id });
export const setCancelled = (id, cancelled) => rpc('set_cancelled', { p_id: id, p_cancelled: cancelled });
export const payables = (from, to) => fetchAll(() => {
  let q = db.from('v_payables').select('*').lte('due_date', to);
  if (from) q = q.gte('due_date', from);
  return q.order('due_date').order('id');
});
/** Contas (com vencimento) pagas ou canceladas do mês e receitas previstas até o fim dele. */
export const settledBills = (from, to) => fetchAll(() => db.from('transactions').select('*').eq('kind', 'expense').in('status', ['paid', 'cancelled']).not('due_date', 'is', null).gte('due_date', from).lte('due_date', to).order('due_date').order('id'));
export const receivables = (to) => fetchAll(() => db.from('transactions').select('*').eq('kind', 'income').eq('status', 'pending').lte('competence_date', to).order('competence_date').order('id'));

export const listRecurring = () => fetchAll(() => db.from('recurring_transactions').select('*').order('description').order('id'));
export const getRecurring = (id) => run(db.from('recurring_transactions').select('*').eq('id', id).single());
export const saveRecurring = (r) => rpc('save_recurring', r);
export const updateRecurring = (r) => rpc('update_recurring', r);
export const endRecurring = (id, from) => rpc('end_recurring', { p_id: id, p_from: from });
