const test = require('node:test');
const assert = require('node:assert');
const L = require('../logic.js');

const fd = { id: 'a', name: 'FD', type: 'fd', invested: 100000, rate: 7, startDate: '2026-01-01', maturityDate: '2027-01-01' };
const bond = { id: 'b', name: 'Bond', type: 'bond', invested: 100000, rate: 8, payout: 'halfyearly', startDate: '2025-03-31', maturityDate: '2027-03-31' };

test('cumulative FD compounds quarterly', () => {
  assert.strictEqual(L.maturityAmount(fd), 107186);
  assert.strictEqual(L.currentValue(fd, '2030-01-01'), 107186);
});
test('month arithmetic clamps to month end', () => {
  assert.strictEqual(L.addMonths('2028-03-31', -1), '2028-02-29');
});
test('bond coupons and maturity', () => {
  const e = L.events([bond], '2026-12-29', 365);
  assert.deepStrictEqual(e.map(x => [x.kind, x.date, x.amount]), [
    ['maturity', '2027-03-31', 100000], ['payout', '2027-03-31', 4000]]);
});
test('overdue maturity stays until closed', () => {
  assert.ok(L.events([fd], '2027-02-01')[0].days < 0);
  assert.strictEqual(L.events([{ ...fd, closed: true }], '2027-02-01').length, 0);
});
test('gain ignores bank balances', () => {
  const t = L.totals([{ type: 'account', invested: 500 }, { type: 'mf', invested: 100, currentValue: 120 }], '2026-12-29');
  assert.deepStrictEqual([t.value, t.gain, t.gainPct], [620, 20, 20]);
});
test('import rejects junk and cleans fields', () => {
  assert.throws(() => L.cleanData({}));
  const d = L.cleanData({ holdings: [{ name: 'x', type: 'constructor', id: '"><img>' }] });
  assert.strictEqual(d.holdings[0].type, 'other');
  assert.match(d.holdings[0].id, /^imp-/);
});
test('exports escape special text', () => {
  const h = { ...fd, name: '=1+1, x' };
  assert.match(L.toCSV([h], '2026-12-29'), /"'=1\+1, x"/);
  assert.match(L.toICS(L.events([h], '2026-12-29')), /SUMMARY:=1\+1\\, x matures/);
});
