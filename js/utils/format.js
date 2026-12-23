// Datas financeiras são sempre texto 'AAAA-MM-DD'. new Date('AAAA-MM-DD') seria meia-noite UTC (dia anterior no Brasil), por isso não é usado.
const TZ = 'America/Sao_Paulo';
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const money = (v) => brl.format(Number(v) || 0).replace('-', '−');
export const percent = (v) => new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(v).replace('-', '−');
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const newId = () => crypto.randomUUID();

/**
 * Lê "8,50", "1.234,56", "R$ 12" ou "12.5" e devolve texto decimal ("1234.56"), ou null se for inválido.
 * Ponto só é decimal quando sozinho e seguido de 1 ou 2 dígitos; "1.234" é mil duzentos e trinta e quatro.
 */
export function parseMoney(text, { allowNegative = false, allowZero = false } = {}) {
  let s = String(text ?? '').replace(/R\$|\s/g, '').replace('−', '-');
  const negative = s.startsWith('-');
  if (negative) s = s.slice(1);
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(s)) return null;
  if (negative && !allowNegative) return null;
  if (!allowZero && !negative && Number(s) === 0) return null;
  return (negative && Number(s) !== 0 ? '-' : '') + s;
}
export const moneyInput = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.'));
/** Centavos inteiros: usado só em prévias na tela; o valor oficial é sempre calculado no banco. */
export const toCents = (decimal) => { const [i, f = ''] = String(decimal).split('.'); return Number(i) * 100 + Number(f.padEnd(2, '0')); };
export const fromCents = (c) => `${Math.trunc(c / 100)}.${String(c % 100).padStart(2, '0')}`;

export const dateBR = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '');
export const monthOf = (iso) => iso.slice(0, 7);
export const monthName = (ym, short = false) => {
  const [y, m] = ym.split('-').map(Number);
  return short ? `${MONTHS[m - 1].slice(0, 3)}/${String(y).slice(2)}` : `${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)} de ${y}`;
};
export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
export const lastDay = (ym) => { const [y, m] = ym.split('-').map(Number); return `${ym}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`; };
/** Data que existe de verdade no calendário (2026-02-31 não existe). */
export const isDate = (s) => /^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(s || '') && s.slice(8) > '00' && s <= lastDay(s.slice(0, 7));
export const daysBetween = (a, b) => { const n = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((n(b) - n(a)) / 864e5); };
export const MONTH_NAMES = MONTHS;

export function relativeDue(iso) {
  const d = daysBetween(today(), iso);
  if (d === 0) return 'vence hoje';
  if (d === 1) return 'vence amanhã';
  if (d > 1) return `vence em ${d} dias`;
  return d === -1 ? 'venceu ontem' : `venceu há ${-d} dias`;
}
