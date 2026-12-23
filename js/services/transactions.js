import { db, run, rpc, fetchAll } from './api.js';

export const saveTransaction = (t) => rpc('save_transaction', t);
export const deleteTransaction = (id) => rpc('delete_transaction', { p_id: id });
export const getTransaction = (id) => run(db.from('transactions').select('*').eq('id', id).single());

export const TYPE_KINDS = { income: ['income'], expense: ['expense', 'card_purchase', 'card_refund', 'card_opening'], transfer: ['transfer'], card_payment: ['card_payment'] };

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function entries(f, options) {
  let q = db.from('v_entries').select('*', options).gte('date', f.from).lte('date', f.to);
  if (f.search) q = q.ilike('search_text', `%${fold(f.search).replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_')}%`);
  if (f.type) q = q.in('kind', TYPE_KINDS[f.type]);
  if (f.category) q = q.eq('category_id', f.category);
  if (f.card) q = q.eq('card_id', f.card);
  if (f.account) q = q.or(`account_id.eq.${f.account},to_account_id.eq.${f.account}`);
  return q.order('date', { ascending: false }).order('created_at', { ascending: false }).order('id');
}
export async function listEntries(f, page, size) {
  try { return await run(entries(f, { count: 'exact' }).range(page * size, page * size + size - 1)); } catch (e) {
    if (e.code === 'PGRST103') return { rows: [], count: null };   // página além do fim
    throw e;
  }
}
export const allEntries = (f) => fetchAll(() => entries(f));
