import { db, rpc, fetchAll } from './api.js';
export const getDashboard = (month) => rpc('get_dashboard', { p_month: `${month}-01` });
export const getReport = (from, to) => rpc('get_report', { p_from: `${from}-01`, p_to: `${to}-01` });

const TABLES = ['accounts', 'categories', 'credit_cards', 'recurring_transactions', 'transactions', 'credit_card_invoices', 'credit_card_purchases', 'credit_card_installments', 'financial_goals', 'monthly_budgets'];
export async function exportEverything() {
  const out = { app: 'finance-control', version: 1, exported_at: new Date().toISOString() };
  for (const t of TABLES) out[t] = await fetchAll(() => db.from(t).select('*').order('created_at').order('id'));
  return out;
}
