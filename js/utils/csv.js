// CSV para Excel em português: ponto e vírgula, vírgula decimal e BOM UTF-8.
/** Texto que o Excel leria como fórmula recebe apóstrofo; números de verdade passam intactos. */
export function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return value.toFixed(2).replace('.', ',');
  let s = String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCSV = (rows) => '\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n');

export function download(name, content, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
