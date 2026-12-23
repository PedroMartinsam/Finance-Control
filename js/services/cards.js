import { db, run, rpc, fetchAll } from './api.js';

export const saveCard = (c) => rpc('save_card', c);
export const deleteCard = (id) => rpc('delete_card', { p_id: id });
export const savePurchase = (p) => rpc('save_purchase', p);
export const deletePurchase = (id) => rpc('delete_purchase', { p_id: id });
export const refundPurchase = (r) => rpc('refund_purchase', r);
export const payCard = (p) => rpc('pay_card', p);
export const previewInvoice = (cardId, date) => rpc('preview_invoice', { p_card_id: cardId, p_date: date });
export const setInvoiceDates = (id, closing, due) => rpc('set_invoice_dates', { p_invoice_id: id, p_closing: closing, p_due: due });
export const listInvoices = (cardId) => fetchAll(() => db.from('v_invoices').select('*').eq('card_id', cardId).order('ref_month'));
export const cardPayments = (cardId) => fetchAll(() => db.from('transactions').select('*').eq('kind', 'card_payment').eq('card_id', cardId).order('paid_on', { ascending: false }).order('id'));

export async function getPurchase(id) {
  const [purchase, parts, refunds] = await Promise.all([
    run(db.from('credit_card_purchases').select('*').eq('id', id).single()),
    fetchAll(() => db.from('credit_card_installments').select('*').eq('purchase_id', id).order('number')),
    run(db.from('credit_card_purchases').select('id,total_amount').eq('refund_of', id)),
  ]);
  const invoice = await run(db.from('credit_card_invoices').select('*').eq('id', parts[0].invoice_id).single());
  return { ...purchase, parts, refunds, first_ref_month: invoice.ref_month };
}
/** Diz se alguma parcela está em fatura que já recebeu pagamento. */
export const touchesPaidInvoice = async (purchase) => (await run(db.from('v_invoices').select('settled_amount').in('id', [...new Set(purchase.parts.map((p) => p.invoice_id))]))).some((i) => i.settled_amount > 0);
/** Itens de uma fatura com os dados da compra. */
export async function invoiceItems(invoiceId) {
  const parts = await fetchAll(() => db.from('credit_card_installments').select('*').eq('invoice_id', invoiceId).order('id'));
  const ids = [...new Set(parts.map((p) => p.purchase_id))], purchases = [];
  for (let i = 0; i < ids.length; i += 100) purchases.push(...await run(db.from('credit_card_purchases').select('*').in('id', ids.slice(i, i + 100))));
  const map = new Map(purchases.map((p) => [p.id, p]));
  return parts.map((p) => ({ ...p, purchase: map.get(p.purchase_id) })).sort((a, b) => b.purchase.purchase_date.localeCompare(a.purchase.purchase_date));
}
