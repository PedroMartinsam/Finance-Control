// node tests/format.test.mjs  (funções puras: valores, datas e CSV)
import assert from 'node:assert/strict';
import { parseMoney, moneyInput, addMonths, lastDay, toCents, fromCents, daysBetween } from '../js/utils/format.js';
import { cell, toCSV } from '../js/utils/csv.js';
for (const [a, b] of [['8,50', '8.50'], ['1.234,56', '1234.56'], ['1.234', '1234'], ['12.5', '12.5'], ['R$ 10', '10'], ['0', null], ['', null], ['-5', null], ['1,234', null], ['abc', null], ['1e5', null], ['8,5', '8.5'], ['1.2.3', null], ['12.345.678,90', '12345678.90']]) assert.equal(parseMoney(a), b, a);
assert.equal(parseMoney('-1.000,10', { allowNegative: true }), '-1000.10');
assert.equal(parseMoney('0', { allowZero: true }), '0');
assert.equal(moneyInput(1234567.5), '1.234.567,50');
assert.equal(addMonths('2026-12', 1), '2027-01'); assert.equal(addMonths('2026-01', -1), '2025-12');
assert.equal(lastDay('2028-02'), '2028-02-29'); assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
assert.equal(fromCents(toCents('100.07')), '100.07'); assert.equal(toCents('8.5'), 850);
assert.equal(cell('=1+1'), "'=1+1"); assert.equal(cell(-8.5), '-8,50'); assert.equal(cell('a;"b"'), '"a;""b"""');
assert.ok(toCSV([['é']]).startsWith('\ufeff'));
console.log('format e csv: ok');
