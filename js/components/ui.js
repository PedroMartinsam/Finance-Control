import { h, replace } from '../utils/dom.js';
import { icon } from '../utils/icons.js';
import { explain, isExpired, isStale } from '../utils/errors.js';

/** Aviso curto no rodapé. action = { label, run } vira um botão (ex.: Desfazer). */
export function toast(text, { error = false, action } = {}) {
  const region = document.getElementById(error ? 'alerts' : 'toasts');
  const el = h('div', { class: `toast${error ? ' is-error' : ''}` }, h('span', {}, text));
  const close = () => el.remove();
  if (action) el.append(h('button', { class: 'btn-link', type: 'button', onclick: async () => { close(); try { await action.run(); } catch (e) { fail(e); } } }, action.label));
  el.append(h('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Fechar aviso', onclick: close }, icon('close')));
  while (region.children.length > 1) region.firstChild.remove();   // no máximo dois avisos por vez
  region.append(el);
  setTimeout(close, error || action ? 9000 : 4500);
}
/** Mostra o erro onde a pessoa está olhando: dentro da janela aberta ou, sem janela, num aviso. */
export function fail(error) {
  console.error(error);
  const body = [...document.querySelectorAll('dialog[open]')].at(-1)?.querySelector('.dialog-body');
  if (body) {
    let box = body.querySelector('.form-error');
    if (!box) { box = h('p', { class: 'form-error', role: 'alert' }); body.append(box); }
    box.textContent = explain(error); box.hidden = false; box.scrollIntoView({ block: 'nearest' });
  } else toast(explain(error), { error: true });
  signal(error);
}
function signal(error) {
  if (isExpired(error)) document.dispatchEvent(new CustomEvent('session-expired'));
  if (isStale(error)) document.dispatchEvent(new CustomEvent('data-stale'));
}

/** Janela modal baseada em <dialog>: foco preso e Esc funcionam nativamente. */
export function openDialog({ title, body, footer, wide = false, canClose = () => true, onclose }) {
  const id = `t${crypto.randomUUID().slice(0, 8)}`;
  const opener = document.activeElement;
  const dialog = h('dialog', { class: `dialog${wide ? ' is-wide' : ''}`, 'aria-labelledby': id });
  const close = async (force) => { if (force !== true && !(await canClose())) return; dialog.close(); };
  dialog.append(
    h('header', { class: 'dialog-head' }, h('h2', { id }, title), h('button', { class: 'btn-icon', type: 'button', 'aria-label': 'Fechar', onclick: close }, icon('close'))),
    ...[body, footer].filter(Boolean));
  dialog.addEventListener('cancel', (e) => { if (e.target !== dialog) return; e.preventDefault(); close(); });
  dialog.addEventListener('close', () => { dialog.remove(); if (opener?.isConnected) opener.focus({ preventScroll: true }); onclose?.(); });
  document.body.append(dialog);
  dialog.showModal();
  return { dialog, close: () => close(true) };
}

export function confirmDialog({ title, text, confirm, danger = false, choices }) {
  return new Promise((resolve) => {
    let answer = null;
    const pick = (value) => () => { answer = value; d.close(); };
    const buttons = choices
      ? choices.map((c) => h('button', { class: `btn${c.danger ? ' is-danger' : ''}`, type: 'button', onclick: pick(c.value) }, c.label))
      : [h('button', { class: `btn ${danger ? 'is-danger' : 'is-primary'}`, type: 'button', onclick: pick(true) }, confirm)];
    const d = openDialog({ title, body: h('p', { class: 'dialog-body' }, text), onclose: () => resolve(answer),
      footer: h('footer', { class: 'dialog-foot' }, h('button', { class: 'btn is-quiet', type: 'button', onclick: pick(null) }, 'Voltar'), ...buttons) });
  });
}

/**
 * Formulário em janela. submit() pode devolver { toast, action } e só fecha se der certo;
 * em erro, tudo que foi digitado permanece e o reenvio usa o mesmo id (não duplica).
 */
export function openForm({ title, fields, submit, submitLabel = 'Salvar', extra, wide, onSaved, askBeforeClose }) {
  let dirty = false, busy = false;
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const button = h('button', { class: 'btn is-primary', type: 'submit' }, submitLabel);
  const markDirty = () => { dirty = true; form.dataset.dirty = '1'; };
  const form = h('form', { class: 'dialog-form', novalidate: true, method: 'dialog',
    oninput: () => markDirty(), onchange: () => markDirty(),
    onsubmit: async (e) => {
      e.preventDefault();
      if (busy) return;
      busy = true; button.disabled = true; button.textContent = 'Salvando…'; error.hidden = true;
      form.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
      try {
        const result = await submit();
        d.close();
        if (result?.toast) toast(result.toast, { action: result.action });
        await onSaved?.();
      } catch (err) {
        if (err instanceof FieldError) { err.control.setAttribute('aria-invalid', 'true'); err.control.closest('details')?.setAttribute('open', ''); err.control.focus(); }
        else { console.error(err); signal(err); }
        error.textContent = err instanceof FieldError ? err.message : explain(err); error.hidden = false;
        error.scrollIntoView({ block: 'nearest' });
      } finally { busy = false; button.disabled = false; button.textContent = submitLabel; }
    } },
  h('div', { class: 'dialog-body' }, fields, error),
  h('footer', { class: 'dialog-foot' }, extra, button));
  const d = openDialog({ title, body: form, wide, canClose: async () => !busy && ((!dirty && !askBeforeClose) || await confirmDialog(askBeforeClose || { title: 'Descartar o que você digitou?', text: 'As alterações ainda não foram salvas.', confirm: 'Descartar', danger: true })) });
  form.querySelector('.dialog-body input:not([type=radio], [readonly]), .dialog-body select')?.focus();
  return { ...d, form };
}

export class FieldError extends Error { constructor(control, message) { super(message); this.control = control; } }

let seq = 0;
export function field(label, control, { hint, className = '' } = {}) {
  const id = control.id || `f${++seq}`;
  control.id = id;
  const hintEl = hint ? h('small', { id: `${id}h`, class: 'hint' }, hint) : null;
  if (hintEl) control.setAttribute('aria-describedby', hintEl.id);
  return h('div', { class: `field ${className}` }, h('label', { for: id }, label), control, hintEl);
}
export const input = (props) => h('input', { type: 'text', autocomplete: 'off', ...props });
export const moneyBox = (value, props = {}) => input({ inputmode: 'decimal', placeholder: '0,00', value, maxlength: 20, ...props });
export const select = (options, value, props = {}) => {
  const el = h('select', props, options.map((o) => (o.group ? h('optgroup', { label: o.group }, o.items.map((x) => h('option', { value: x.value }, x.label))) : h('option', { value: o.value }, o.label))));
  if (value !== undefined && value !== null) el.value = value;
  return el;
};
export const checkbox = (label, checked, props = {}) => { const box = h('input', { type: 'checkbox', checked, ...props }); return { box, el: h('label', { class: 'check' }, box, h('span', {}, label)) }; };

/** Botões de escolha única (rádio visual). */
export function segmented(label, options, value, onchange) {
  const name = `s${++seq}`;
  const el = h('fieldset', { class: 'segmented' }, h('legend', { class: 'sr-only' }, label), options.map((o) => h('label', {}, h('input', { type: 'radio', name, value: o.value, checked: o.value === value, disabled: o.disabled, onchange: () => { api.value = o.value; onchange?.(o.value); } }), h('span', {}, o.label))));
  const api = { el, value, set(v) { api.value = v; const r = [...el.querySelectorAll('input')].find((x) => x.value === v); if (r) r.checked = true; onchange?.(v); } };
  return api;
}

export const button = (label, onclick, { kind = '', iconName, small, ...rest } = {}) => h('button', { class: `btn ${kind}${small ? ' is-small' : ''}`, type: 'button', onclick, ...rest }, iconName && icon(iconName), label);
export const iconButton = (name, label, onclick, props = {}) => h('button', { class: 'btn-icon', type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const empty = (title, text, action) => h('div', { class: 'empty' }, h('strong', {}, title), h('p', {}, text), action);
export const panel = (title, ...children) => h('section', { class: 'panel' }, title && h('header', { class: 'panel-head' }, ...(Array.isArray(title) ? [h('h2', {}, title[0]), ...title.slice(1)] : [h('h2', {}, title)])), ...children);

/** Executa uma ação com o botão travado, para clique duplo não repetir. */
export const guarded = (fn) => async (e) => {
  const b = e.currentTarget; if (b.disabled) return;
  b.disabled = true;
  try { await fn(e); } catch (err) { fail(err); } finally { b.disabled = false; }
};
export { replace };
