import { h } from '../utils/dom.js';
import { money } from '../utils/format.js';
import { table } from './bits.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const live = new Set();
/** Destrói os gráficos da tela anterior ao trocar de página. */
export function clearCharts() { live.forEach((c) => c.destroy()); live.clear(); }

function base(horizontal) {
  const text = css('--text-2'), grid = css('--line');
  const value = { beginAtZero: true, border: { display: false }, grid: { color: grid }, ticks: { color: text, maxTicksLimit: 5, callback: (v) => compact.format(v) } };
  const label = { grid: { display: false }, border: { color: grid }, ticks: { color: text, autoSkip: !horizontal } };
  return {
    responsive: true, maintainAspectRatio: false, animation: matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 250 },
    font: { family: 'Hanken Grotesk' }, indexAxis: horizontal ? 'y' : 'x', interaction: { mode: 'index', intersect: false, axis: horizontal ? 'y' : 'x' },
    scales: horizontal ? { x: value, y: label } : { x: label, y: value },
    plugins: { legend: { display: false }, tooltip: { backgroundColor: css('--surface-3'), titleColor: css('--text'), bodyColor: css('--text'), padding: 10, cornerRadius: 6, boxPadding: 4, callbacks: { label: (c) => ` ${c.dataset.label}: ${money(c.raw)}` } } },
  };
}

/** Gráfico com título acessível, legenda em HTML e a mesma informação em tabela. */
function mount({ type, labels, series, horizontal = false, title, height = 240 }) {
  const canvas = h('canvas', { role: 'img', 'aria-label': `${title}. Os valores estão na tabela abaixo do gráfico.` });
  const wrap = h('figure', { class: 'chart' },
    series.length > 1 && h('div', { class: 'legend' }, series.map((s) => h('span', {}, h('i', { vars: { '--c': css(s.color) } }), s.label))),
    h('div', { class: 'chart-box', vars: { '--h': `${height}px` } }, canvas),
    h('details', { class: 'chart-table' }, h('summary', {}, 'Ver em tabela'), table(['', ...series.map((s) => ({ label: s.label, num: true }))], labels.map((l, i) => [l, ...series.map((s) => (s.data[i] === null ? '—' : money(s.data[i])))]), title)));
  requestAnimationFrame(() => {
    if (!canvas.isConnected) return;
    window.Chart.defaults.font.family = '"Hanken Grotesk", system-ui, sans-serif';
    live.add(new window.Chart(canvas, { type, options: base(horizontal), data: { labels, datasets: series.map((s) => ({
      label: s.label, data: s.data.map((v) => (v === null ? null : Number(v))), backgroundColor: css(s.color), borderColor: css(s.color),
      ...(type === 'bar' ? { borderRadius: 4, borderSkipped: 'start', maxBarThickness: horizontal ? 18 : 22, categoryPercentage: 0.7, barPercentage: 0.86 }
        : { borderWidth: 2, pointRadius: labels.length > 14 ? 0 : 4, pointHoverRadius: 6, tension: 0, pointBorderColor: css('--surface'), pointBorderWidth: 2 }) })) } }));
  });
  return wrap;
}
export const incomeVsExpense = (labels, income, expense) => mount({ type: 'bar', labels, title: 'Receitas e despesas por mês', series: [{ label: 'Receitas', data: income, color: '--chart-in' }, { label: 'Despesas', data: expense, color: '--chart-out' }] });
export const byCategory = (rows) => mount({ type: 'bar', horizontal: true, labels: rows.map((r) => r.name), title: 'Despesas por categoria', height: Math.max(110, rows.length * 34 + 30), series: [{ label: 'Despesas', data: rows.map((r) => r.amount), color: '--chart-out' }] });
export const lineChart = (title, labels, label, data, color = '--chart-line') => mount({ type: 'line', labels, title, series: [{ label, data, color }] });
