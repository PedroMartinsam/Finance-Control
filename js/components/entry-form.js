// Formulário único de lançamento: despesa, receita, transferência, compra no cartão e recorrência.
import { h, replace } from '../utils/dom.js';
import { openForm, openDialog, field, input, moneyBox, select, segmented, checkbox, confirmDialog, toast, FieldError, button, fail } from './ui.js';
import { METHOD_LABEL } from './bits.js';
import { store, active, category } from '../services/store.js';
import { saveTransaction, deleteTransaction, getTransaction } from '../services/transactions.js';
import { saveRecurring, updateRecurring, endRecurring, undoPayment, setCancelled } from '../services/bills.js';
import { savePurchase, deletePurchase, getPurchase, previewInvoice, refundPurchase, touchesPaidInvoice } from '../services/cards.js';
import { today, newId, parseMoney, moneyInput, money, dateBR, toCents, fromCents, monthName } from '../utils/format.js';
import { getPref, setPref } from '../utils/prefs.js';
import { changed } from '../utils/events.js';
import { openAccountForm } from './account-form.js';

const opt = (list) => list.map((x) => ({ value: x.id, label: x.name }));
const REPEAT = [{ value: '', label: 'Não repete' }, { value: 'weekly', label: 'Toda semana' }, { value: 'monthly', label: 'Todo mês' }, { value: 'yearly', label: 'Todo ano' }];
const DESTRUCTIVE = { class: 'btn is-quiet is-danger-text', type: 'button' };

/** Abre um lançamento existente a partir de uma linha do histórico (parcela abre a compra inteira). */
export async function openEntry(entry) {
  try {
    if (entry.source === 'installment') {
      const p = await getPurchase(entry.purchase_id);
      return p.kind === 'refund' ? openReadOnly('Estorno', p.description, p.total_amount, p.purchase_date, async () => { await deletePurchase(p.id); }) : openEntryForm({ purchase: p });
    }
    const t = await getTransaction(entry.id);
    return t.kind === 'card_payment' ? openReadOnly('Pagamento de cartão', t.description, t.amount, t.paid_on, async () => { await deleteTransaction(t.id); }) : openEntryForm({ transaction: t });
  } catch (e) { fail(e); }
}

/** Estornos e pagamentos de cartão não têm o que editar: para corrigir, exclui e registra de novo. */
function openReadOnly(title, description, value, date, remove) {
  const d = openDialog({ title, body: h('div', { class: 'dialog-body' }, h('p', { class: 'form-lead' }, h('strong', {}, description)), h('p', {}, `${money(value)} em ${dateBR(date)}`), h('p', { class: 'hint' }, 'Para corrigir valor ou data, exclua e registre de novo.')),
    footer: h('footer', { class: 'dialog-foot' }, h('button', { class: 'btn is-danger', type: 'button', onclick: async (e) => {
      e.target.disabled = true;
      try { await remove(); d.close(); toast('Excluído.'); await changed(); } catch (err) { e.target.disabled = false; fail(err); }
    } }, 'Excluir')) });
}

export function openEntryForm({ transaction: t, purchase: p, kind = 'expense', pending = false, cardId, opening = false } = {}) {
  if (!store.accounts.some((a) => !a.archived_at) && !cardId && !p) return openAccountForm(null, { first: true, onSaved: () => openEntryForm({ kind, pending }) });
  const editing = t || p, id = editing?.id || newId(), recurringId = editing?.recurring_id;
  opening = opening || p?.kind === 'opening';
  let type = t?.kind || (p ? 'expense' : kind);
  let invoices = [];

  // ----- campos -----
  const value = moneyBox(moneyInput(t?.amount ?? p?.total_amount), { class: 'money-lg', autofocus: true, 'aria-label': 'Valor em reais' });
  const desc = input({ value: editing?.description || '', maxlength: 120, placeholder: 'Ex.: Guaraná' });
  const date = input({ type: 'date', value: t?.event_date || p?.purchase_date || today() });
  const due = input({ type: 'date', value: t?.due_date || '' });
  const notes = h('textarea', { rows: 2, maxlength: 500 }); notes.value = editing?.notes || '';
  const cat = h('select', { onchange: () => paintChips() });
  const chips = h('div', { class: 'chips' });
  const lastAcc = getPref('account');
  const acc = select(opt(active(store.accounts, t?.account_id)), t?.account_id || (store.accounts.some((a) => a.id === lastAcc && !a.archived_at) ? lastAcc : undefined), { onchange: () => sync() });
  const to = select(opt(active(store.accounts, t?.to_account_id)), t?.to_account_id);
  const cardSel = select(opt(active(store.cards, p?.card_id)), p?.card_id || cardId || getPref('card'), { onchange: () => sync() });
  if (cardSel.selectedIndex < 0) cardSel.selectedIndex = 0;
  const methods = Object.entries(METHOD_LABEL).filter(([k]) => k !== 'credit' || (store.cards.some((c) => !c.archived_at) || p)).map(([v, label]) => ({ value: v, label }));
  let startMethod = p || cardId ? 'credit' : t ? t.payment_method || '' : getPref('method', 'pix');
  if (!t && !methods.some((m) => m.value === startMethod)) startMethod = 'pix';
  const method = select([{ value: '', label: 'Não informar' }, ...methods.filter((m) => !t || m.value !== 'credit')], startMethod, { onchange: () => sync(), disabled: !!p });
  const parts = input({ type: 'number', inputmode: 'numeric', min: 1, max: 72, value: p?.installments_total || 1, oninput: () => sync() });
  const started = checkbox('Já começou antes de usar o sistema', (p?.first_installment || 1) > 1, { onchange: () => sync() });
  const first = input({ type: 'number', inputmode: 'numeric', min: 1, max: 72, value: p?.first_installment || 2, oninput: () => sync() });
  const invoice = h('select', {});
  const plan = h('p', { class: 'hint', 'aria-live': 'polite' });
  const repeat = select(REPEAT, '', { onchange: () => sync() });
  const repeatEnd = select([{ value: '', label: 'Sem data para acabar' }, { value: 'count', label: 'Número de vezes' }, { value: 'date', label: 'Até uma data' }], '', { onchange: () => sync() });
  const repeatCount = input({ type: 'number', inputmode: 'numeric', min: 1, max: 600, value: 12 }), repeatUntil = input({ type: 'date' });
  const status = segmented('Situação', [{ value: 'paid', label: 'Já paguei' }, { value: 'pending', label: 'Vou pagar' }], t ? (t.status === 'paid' ? 'paid' : 'pending') : pending ? 'pending' : 'paid', () => sync());
  const paidOn = input({ type: 'date', max: today(), value: t?.paid_on || '' }), paidValue = moneyBox(moneyInput(t?.paid_amount));
  const scope = segmented('Aplicar alteração em', [{ value: 'one', label: 'Só esta' }, { value: 'next', label: 'Esta e as próximas' }], 'one', () => sync());

  // enquanto o valor pago for igual ao previsto, os dois mudam juntos
  let paidFollows = t?.status === 'paid' && Number(t.paid_amount) === Number(t.amount);
  paidValue.addEventListener('input', () => { paidFollows = false; sync(); });
  const paidDiffers = t?.status === 'paid' && (Number(t.paid_amount) !== Number(t.amount) || t.paid_on !== t.event_date);

  if (p && p.first_installment > 1) value.value = moneyInput(p.parts.at(-1).amount);

  // ----- blocos -----
  const f = {
    value: h('div', { class: 'money-field' }, h('span', {}, 'R$'), value), valueNote: h('p', { class: 'hint' }), chips, cat: field('Categoria', cat), desc: field('Descrição', desc, { hint: 'Se deixar em branco, usa o nome da categoria.' }), status: status.el,
    method: field('Forma de pagamento', method), acc: field('Conta', acc), to: field('Para a conta', to), card: field('Cartão', cardSel), date: field('Data', date), due: field('Vencimento', due),
    parts: field('Parcelas', parts), invoice: field('Fatura', invoice), plan, started: started.el, first: field('Número da próxima parcela a pagar', first),
    paidOn: field('Pago em', paidOn), paidValue: field('Valor pago', paidValue), repeat: field('Repetir', repeat), repeatEnd: field('Até quando', repeatEnd), repeatCount: field('Quantas vezes', repeatCount), repeatUntil: field('Última data', repeatUntil), notes: field('Observações', notes),
    scope: h('div', { class: 'field' }, h('span', { class: 'label' }, 'Este lançamento se repete. Aplicar em'), scope.el), nextNote: h('p', { class: 'hint' }, 'Muda descrição, valor, categoria, conta, forma de pagamento e observações das pendentes. Datas e contas já pagas ficam como estão.'),
  };
  const types = segmented('Tipo', [{ value: 'expense', label: 'Despesa' }, { value: 'income', label: 'Receita' }, { value: 'transfer', label: 'Transferência' }], type, (v) => { type = v; fillCategories(); sync(); });
  const more = h('details', { class: 'more', open: !!(editing?.notes) }, h('summary', {}, 'Mais opções'), f.due, h('div', { class: 'row' }, f.repeat, f.repeatEnd), f.repeatCount, f.repeatUntil, f.started, f.first, f.notes);

  function fillCategories() {
    const k = type === 'income' ? 'income' : 'expense', keep = editing?.category_id;
    const list = active(store.categories, keep).filter((c) => c.kind === k);
    const recent = getPref(`cats:${k}`, []).filter((x) => list.some((c) => c.id === x));
    replace(cat, h('option', { value: '' }, 'Escolha'), list.map((c) => h('option', { value: c.id }, c.name)));
    cat.value = keep && category(keep)?.kind === k ? keep : '';
    const shown = [...recent, ...list.map((c) => c.id).filter((x) => !recent.includes(x))].slice(0, 6);
    replace(chips, shown.map((x) => h('button', { class: 'chip', type: 'button', dataset: { id: x }, onclick: () => { cat.value = x; cat.dispatchEvent(new Event('change', { bubbles: true })); } }, category(x).name)));
    paintChips();
  }
  function paintChips() { for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.id === cat.value)); }

  const onCard = () => type === 'expense' && (opening || method.value === 'credit');
  const show = (el, on) => { el.hidden = !on; };
  let previewKey = '';
  function sync() {
    const credit = onCard(), transfer = type === 'transfer', next = recurringId && scope.value === 'next';
    if (!editing && !credit && !transfer && date.value > today() && status.value === 'paid') return status.set('pending');
    const isPending = !credit && !transfer && status.value === 'pending', repeating = !editing && !transfer && !opening && repeat.value;
    const income = type === 'income';
    status.el.querySelectorAll('span')[0].textContent = `${income ? 'Já recebi' : 'Já paguei'}${repeating ? ' a primeira' : ''}`;
    status.el.querySelectorAll('span')[1].textContent = income ? 'Vou receber' : 'Vou pagar';
    f.acc.querySelector('label').textContent = transfer ? 'Da conta' : income ? 'Conta de recebimento' : 'Conta utilizada';
    f.date.querySelector('label').textContent = repeating ? 'Primeira data' : transfer ? 'Data' : income ? (isPending ? 'Previsão de recebimento' : 'Data de recebimento') : 'Data da compra';
    desc.placeholder = income ? 'Ex.: Salário de dezembro' : transfer ? 'Ex.: Guardar para a reserva' : 'Ex.: Guaraná';
    show(types.el, !editing && !cardId && !opening); show(f.cat, !transfer && !opening); show(chips, !editing && !transfer && !opening);
    show(f.method, !transfer && !opening && !income); show(f.acc, !credit); show(f.to, transfer); show(f.card, credit);
    show(f.status, !transfer && !credit && !(repeating && date.value > today()) && t?.status !== 'cancelled' && !next); show(f.date, !next);
    // conta a pagar: o vencimento é o campo principal
    if (isPending && !income && !repeating) { if (f.due.parentElement === more) f.date.after(f.due); } else if (f.due.parentElement !== more) more.children[0].after(f.due);
    show(f.due, !transfer && !credit && !income && !repeating && !next);
    show(f.paidOn, !!t && status.value === 'paid' && !transfer && !next && !!(due.value || t.due_date || paidDiffers));
    f.paidOn.querySelector('label').textContent = income ? 'Recebido em' : 'Pago em'; f.paidValue.querySelector('label').textContent = income ? 'Valor recebido' : 'Valor pago'; show(f.paidValue, !f.paidOn.hidden);
    show(f.parts, credit && !repeating && !recurringId);  show(f.started, credit && !repeating && !opening && !recurringId && Number(parts.value) > 1);
    const running = !f.started.hidden && started.box.checked; show(f.first, running); show(f.invoice, credit && !repeating && !next && !running);
    show(f.repeat, !editing && !transfer && !opening); show(f.repeatEnd, !!repeating); show(f.repeatCount, !!repeating && repeatEnd.value === 'count'); show(f.repeatUntil, !!repeating && repeatEnd.value === 'date');
    show(f.scope, !!recurringId && (t ? t.status === 'pending' : p.purchase_date > today())); show(f.nextNote, !!next);
    const separate = !f.paidOn.hidden && !paidFollows;
    show(f.valueNote, running || separate); f.valueNote.textContent = running ? 'Digite o valor de cada parcela. O total das que faltam é calculado.' : `Este é o valor previsto. O saldo e os relatórios usam o valor ${income ? 'recebido' : 'pago'}, mais abaixo.`;
    show(plan, credit && !repeating);
    if (credit && !repeating) paintPlan(running);
    const key = credit && !repeating && cardSel.value && date.value ? `${cardSel.value}|${date.value}` : '';
    if (key && key !== previewKey) { previewKey = key; loadInvoices(key); }
  }
  function paintPlan(running) {
    const v = parseMoney(value.value), n = Number(parts.value) || 1;
    if (!v || n < 2) { plan.textContent = opening ? 'Entra na fatura e no limite, mas não conta como despesa.' : ''; return; }
    if (running) { const left = n - Number(first.value) + 1; plan.textContent = left > 0 ? `Faltam ${left} parcelas: ${money(fromCents(toCents(v) * left))} no total.` : ''; return; }
    const cents = toCents(v), each = Math.trunc(cents / n), head = cents - each * (n - 1);
    plan.textContent = head === each ? `${n}x de ${money(fromCents(each))}` : `1x de ${money(fromCents(head))} e ${n - 1}x de ${money(fromCents(each))}`;
  }
  async function loadInvoices(key) {
    try { const list = await previewInvoice(cardSel.value, date.value); if (key !== previewKey) return; invoices = list; }
    catch { invoices = []; }
    const running = !f.first.hidden, keep = p && p.card_id === cardSel.value && p.purchase_date === date.value && !running;
    replace(invoice, invoices.map((i) => h('option', { value: i.ref_month }, `Vence em ${dateBR(i.due_date)}${i.suggested ? ' (sugerida)' : ''}`)));
    if (keep && !invoices.some((i) => i.ref_month === p.first_ref_month)) invoice.append(h('option', { value: p.first_ref_month }, `Fechamento em ${monthName(p.first_ref_month.slice(0, 7))}`));
    invoice.value = keep ? p.first_ref_month : invoices.find((i) => i.suggested)?.ref_month || '';
  }
  [date, due].forEach((x) => x.addEventListener('change', sync)); value.addEventListener('input', () => { if (paidFollows) paidValue.value = value.value; if (onCard()) paintPlan(!f.first.hidden); });

  // ----- gravação -----
  function read() {
    const v = parseMoney(value.value);
    if (!v) throw new FieldError(value, 'Digite um valor maior que zero, como 8,50.');
    if (type !== 'transfer' && !opening && !cat.value) throw new FieldError(cat, 'Escolha a categoria.');
    if (!date.value) throw new FieldError(date, 'Informe a data.');
    if (type === 'transfer' && acc.value === to.value) throw new FieldError(to, 'Escolha duas contas diferentes. Crie outra conta em Ajustes, se precisar.');
    return v;
  }
  const remember = () => {
    if (type !== 'transfer' && cat.value) { const k = `cats:${type}`; setPref(k, [cat.value, ...getPref(k, []).filter((x) => x !== cat.value)].slice(0, 6)); }
    if (onCard()) setPref('card', cardSel.value); else setPref('account', acc.value);
    if (type === 'expense' && method.value) setPref('method', method.value);
  };
  async function submit() {
    const v = read(), credit = onCard(), next = recurringId && !f.scope.hidden && scope.value === 'next';
    const common = { p_description: desc.value, p_category_id: opening || type === 'transfer' ? null : cat.value, p_notes: notes.value || null };
    if (next) {
      const n = await updateRecurring({ p_id: recurringId, p_from: editing.occurrence_date, ...common, p_amount: v, p_account_id: p ? null : acc.value, p_payment_method: p ? null : method.value || null });
      return { toast: `${n} lançamento${n === 1 ? '' : 's'} atualizado${n === 1 ? '' : 's'}.` };
    }
    if (!editing && type !== 'transfer' && !opening && repeat.value) {
      if (repeatEnd.value === 'date' && (!repeatUntil.value || repeatUntil.value < date.value)) throw new FieldError(repeatUntil, 'A última data precisa ser depois da primeira.');
      const count = Number(repeatCount.value), firstPaid = !credit && !f.status.hidden && status.value === 'paid';
      if (repeatEnd.value === 'count' && !(Number.isInteger(count) && count >= 1 && count <= 600)) throw new FieldError(repeatCount, 'Informe um número de 1 a 600.');
      await saveRecurring({ p_id: id, p_kind: type, ...common, p_amount: v, p_account_id: credit ? null : acc.value, p_card_id: credit ? cardSel.value : null, p_payment_method: credit || type === 'income' ? null : method.value || null,
        p_frequency: repeat.value, p_start_date: date.value, p_end_date: repeatEnd.value === 'date' ? repeatUntil.value : null, p_count: repeatEnd.value === 'count' ? count : null, p_first_paid: firstPaid });
      remember();
      return { toast: credit ? 'Cobrança recorrente criada no cartão.' : `Recorrência criada, com a primeira ${firstPaid ? (type === 'income' ? 'já recebida' : 'já paga') : 'pendente'}. As próximas estão em Contas.` };
    }
    if (credit) {
      const n = Number(parts.value), running = !f.first.hidden, k = running ? Number(first.value) : 1;
      if (!Number.isInteger(n) || n < 1 || n > 72) throw new FieldError(parts, 'Informe de 1 a 72 parcelas.');
      if (running && !(Number.isInteger(k) && k >= 2 && k <= n)) throw new FieldError(first, `Informe um número de 2 a ${n}.`);
      if (date.value > today() && !p?.recurring_id) throw new FieldError(date, 'Compra no cartão não pode ter data futura. Para uma cobrança que se repete, use Repetir.');
      if (toCents(v) < n && !running) throw new FieldError(value, 'O valor precisa ter pelo menos R$ 0,01 por parcela.');
      const unchanged = running && p && p.first_installment === k && p.installments_total === n && moneyInput(p.parts.at(-1).amount) === moneyInput(v);
      const saved = await savePurchase({ p_id: id, p_card_id: cardSel.value, p_kind: opening ? 'opening' : 'purchase', ...common, p_purchase_date: date.value,
        p_total: unchanged ? p.total_amount : running ? fromCents(toCents(v) * (n - k + 1)) : v, p_installments: n, p_first_installment: k,
        p_first_ref_month: running ? (p && p.first_installment === k && p.purchase_date === date.value && p.card_id === cardSel.value ? p.first_ref_month : null) : invoice.value || null, p_updated_at: p?.updated_at || null });
      remember();
      return { toast: p ? 'Compra atualizada.' : 'Compra registrada no cartão.', action: p ? null : { label: 'Desfazer', run: async () => { await deletePurchase(saved.id); await changed(); } } };
    }
    const cancelled = t?.status === 'cancelled', st = cancelled ? 'cancelled' : status.value;
    if (st === 'paid' && date.value > today() && f.paidOn.hidden) throw new FieldError(date, 'A data não pode estar no futuro para algo já pago ou recebido.');
    let pv = null, po = null;
    if (st === 'paid' && !f.paidOn.hidden) {
      pv = parseMoney(paidValue.value || value.value); po = paidOn.value || today();
      if (!pv) throw new FieldError(paidValue, 'Digite o valor pago, como 8,50.');
      if (po > today()) throw new FieldError(paidOn, 'A data não pode estar no futuro.');
    }
    const saved = await saveTransaction({ p_id: id, p_kind: type, ...common, p_amount: v, p_account_id: acc.value, p_to_account_id: type === 'transfer' ? to.value : null,
      p_payment_method: type === 'expense' ? method.value || null : null, p_event_date: date.value, p_due_date: type === 'expense' ? due.value || null : t?.due_date ? date.value : null, p_status: st, p_paid_on: po, p_paid_amount: pv, p_updated_at: t?.updated_at || null });
    remember();
    const label = { expense: st === 'pending' ? 'Conta a pagar registrada.' : 'Despesa registrada.', income: st === 'pending' ? 'Receita prevista registrada.' : 'Receita registrada.', transfer: 'Transferência registrada.' }[type];
    return { toast: t ? 'Lançamento atualizado.' : label, action: t ? null : { label: 'Desfazer', run: async () => { await deleteTransaction(saved.id); await changed(); } } };
  }

  // ----- ações extras na edição -----
  let acting = false;
  const act = (fn, message) => async () => { if (acting) return; acting = true; try { if (await fn() === false) return; dlg.close(); toast(message); await changed(); } catch (e) { fail(e); } finally { acting = false; } };
  const extra = editing && h('div', { class: 'foot-actions' },
    h('button', { ...DESTRUCTIVE, onclick: act(() => removeEntry(editing, !!p), 'Excluído.') }, 'Excluir'),
    t?.status === 'paid' && type !== 'transfer' && button(type === 'income' ? 'Desfazer recebimento' : 'Desfazer pagamento', act(() => undoPayment(t.id), 'Voltou para pendente.'), { kind: 'is-quiet' }),
    t && ['pending', 'cancelled'].includes(t.status) && button(t.status === 'pending' ? 'Cancelar conta' : 'Reativar', act(() => setCancelled(t.id, t.status === 'pending'), t.status === 'pending' ? 'Conta cancelada.' : 'Conta reativada.'), { kind: 'is-quiet' }),
    p?.kind === 'purchase' && button('Estornar', () => { dlg.close(); openRefund(p); }, { kind: 'is-quiet' }));

  const title = opening ? 'Dívida anterior do cartão' : p ? 'Editar compra no cartão' : t ? 'Editar lançamento' : pending ? 'Nova conta a pagar' : 'Novo lançamento';
  const dlg = openForm({ title, submitLabel: 'Salvar', onSaved: changed, submit, extra,
    fields: [types.el, f.value, f.valueNote, f.plan, chips, f.cat, f.desc, f.status, h('div', { class: 'row' }, f.method, f.acc, f.card, f.to), h('div', { class: 'row' }, f.parts, f.invoice), f.date, h('div', { class: 'row' }, f.paidOn, f.paidValue), f.scope, f.nextNote, more] });
  fillCategories(); sync(); value.focus(); if (editing) value.select();
}

/** Exclui um lançamento; se for recorrente, pergunta se vale para as próximas. */
export async function removeEntry(item, isPurchase) {
  const settled = isPurchase && item.parts && await touchesPaidInvoice(item);
  const what = settled ? 'Há parcelas em fatura que já recebeu pagamento. O valor pago a mais vira crédito nas próximas faturas.' : isPurchase && item.installments_total > 1 ? `Todas as ${item.installments_total} parcelas saem das faturas.` : 'O saldo e os relatórios são recalculados.';
  if (item.recurring_id) {
    const a = await confirmDialog({ title: `Excluir “${item.description}”?`, text: `Este lançamento faz parte de uma recorrência.${settled ? ' Ele está em fatura que já recebeu pagamento: o valor vira crédito no cartão.' : ''}`, choices: [{ value: 'one', label: 'Só este', danger: true }, { value: 'next', label: 'Este e os próximos', danger: true }] });
    if (!a) return false;
    if (a === 'next') await endRecurring(item.recurring_id, item.occurrence_date);
    if (isPurchase) await deletePurchase(item.id); else await deleteTransaction(item.id);
    return true;
  }
  if (!await confirmDialog({ title: `Excluir “${item.description}”?`, text: what, confirm: 'Excluir', danger: true })) return false;
  if (isPurchase) await deletePurchase(item.id); else await deleteTransaction(item.id);
  return true;
}

function openRefund(p) {
  const id = newId(), used = p.refunds.reduce((s, r) => s + toCents(r.total_amount), 0), left = fromCents(toCents(p.total_amount) - used);
  const value = moneyBox(moneyInput(left)), date = input({ type: 'date', value: today(), max: today(), min: p.purchase_date });
  openForm({ title: 'Estornar compra', submitLabel: 'Registrar estorno', onSaved: changed,
    fields: [h('p', { class: 'form-lead' }, h('strong', {}, p.description), ` pode ser estornada em até ${money(left)}`), field('Valor do estorno', value), field('Data', date, { hint: 'O crédito entra na fatura aberta nessa data e reduz a despesa da categoria.' })],
    submit: async () => {
      const v = parseMoney(value.value); if (!v) throw new FieldError(value, 'Digite um valor maior que zero.');
      if (!date.value) throw new FieldError(date, 'Informe a data.');
      await refundPurchase({ p_id: id, p_purchase_id: p.id, p_amount: v, p_date: date.value, p_ref_month: null });
      return { toast: 'Estorno registrado.' };
    } });
}
