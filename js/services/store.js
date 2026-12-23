// Cadastros usados em todas as telas, em memória. A fonte continua sendo o banco: refresh() relê tudo.
import { db, run, rpc, fetchAll, create, update } from './api.js';
import { today } from '../utils/format.js';

export const store = { accounts: [], cards: [], categories: [], user: null };
let generatedOn = null;

export async function boot(user) {
  store.user = user;
  await rpc('init_user');
  await refresh();
}
export async function refresh() {
  if (generatedOn !== today()) { await rpc('generate_recurring'); generatedOn = today(); }
  [store.accounts, store.cards, store.categories] = await Promise.all([
    fetchAll(() => db.from('v_accounts').select('*').order('name').order('id')),
    fetchAll(() => db.from('v_cards').select('*').order('name').order('id')),
    fetchAll(() => db.from('categories').select('*').order('name').order('id')),
  ]);
}
const byId = (list, id) => list.find((x) => x.id === id);
export const category = (id) => byId(store.categories, id);
export const account = (id) => byId(store.accounts, id);
export const card = (id) => byId(store.cards, id);
/** Itens para seletores: esconde arquivados, exceto o que o registro já usa. */
export const active = (list, keepId) => list.filter((x) => !x.archived_at || x.id === keepId);
export const placeOf = (e) => (e.card_id && e.source === 'installment' ? card(e.card_id)?.name : e.kind === 'transfer' ? `${account(e.account_id)?.name} para ${account(e.to_account_id)?.name}` : account(e.account_id)?.name) || '';

export const saveAccount = (item, values) => (item ? update('accounts', item, values) : create('accounts', values));
export const deleteAccount = (id) => run(db.from('accounts').delete().eq('id', id).select());
export const saveCategory = (item, values) => (item ? update('categories', item, values) : create('categories', values));
export const deleteCategory = (id) => run(db.from('categories').delete().eq('id', id).select());
