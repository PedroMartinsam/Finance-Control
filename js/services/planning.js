import { db, run, fetchAll, create, update } from './api.js';
export const listGoals = () => fetchAll(() => db.from('financial_goals').select('*').order('created_at').order('id'));
export const saveGoal = (item, v) => (item ? update('financial_goals', item, v) : create('financial_goals', v));
/** Soma ao progresso: se outra aba já somou, recusa, mesmo que o total final seja igual. */
export const addToGoal = (item, total) => update('financial_goals', item, { current_amount: total }, { relative: true });
export const deleteGoal = (id) => run(db.from('financial_goals').delete().eq('id', id).select());
/** amount null = sem limite a partir deste mês. */
export const saveBudget = (month, amount) => run(db.from('monthly_budgets').upsert({ month, amount }, { onConflict: 'user_id,month' }).select().single());
