const test = require('node:test');
const assert = require('node:assert');
const L = require('../apps-script/Logic.js');

const rd = { type: 'rd', name: 'RD', monthly: 1000, payDay: 5, rate: 6, startDate: '2026-01-20', maturityDate: '2027-01-20', payout: 'maturity' };
const bond = { type: 'bond', name: 'B', invested: 100000, rate: 10, payout: 'quarterly', maturityAmount: 110000, startDate: '2026-12-17', maturityDate: '2027-12-24' };

test('RD counts only instalments already paid', () => {
  assert.strictEqual(L.invested(rd, '2026-03-04'), 2000);
  assert.strictEqual(L.invested(rd, '2030-01-01'), 12000);
  assert.ok(L.value(rd, '2027-01-20') > 12000);
});
test('payout bond returns principal plus interest dates', () => {
  const e = L.events([bond], '2026-12-29', 400);
  assert.strictEqual(e.filter(x => x.kind === 'interest').length, 4);
  assert.strictEqual(e.find(x => x.kind === 'maturity').amount, 100000);
});
test('cumulative bond grows to its maturity amount', () => {
  const b = { ...bond, payout: 'maturity' };
  assert.strictEqual(L.value(b, '2028-01-01'), 110000);
});
test('pending IPO and closed entries are left out', () => {
  const s = L.summary([{ type: 'ipo', invested: 5 }, { type: 'mf', invested: 5, closed: true }, { type: 'account', currentValue: 7 }], '2026-12-29');
  assert.deepStrictEqual([s.total, s.gain], [7, 0]);
});
test('AMFI lines give NAV and date', () => {
  const t = '135762;INF846K01WO1;-;Fund;Direct Plan;Growth Option;31.4826;28-Dec-2026\r\n';
  assert.deepStrictEqual(L.parseNav(t, [135762]), { 135762: { price: 31.4826, date: '2026-12-28' } });
  assert.strictEqual(L.parseNav(t, ['INF846K01WO1']).INF846K01WO1.price, 31.4826);
});
test('website and Apps Script share the same calculations', () => {
  const fs = require('node:fs');
  assert.strictEqual(fs.readFileSync(__dirname + '/../docs/logic.js', 'utf8'), fs.readFileSync(__dirname + '/../apps-script/Logic.js', 'utf8'));
});
test('SIP adds each instalment once, after its NAV arrives', () => {
  const f = { type: 'mf', monthly: 4000, payDay: 5, invested: 1000, units: 10, amfiCode: '1', price: 100, priceDate: '2027-01-04', sipLast: '2026-12-29' };
  assert.strictEqual(L.sip(f, '2027-01-05'), null);
  const c = L.sip({ ...f, priceDate: '2027-01-05' }, '2027-01-06');
  assert.deepStrictEqual(c, { sipLast: '2027-01-05', invested: 5000, units: 49.998 });
  assert.strictEqual(L.sip({ ...f, ...c }, '2027-01-07'), null);
  assert.deepStrictEqual(L.sip({ ...f, sipLast: '' }, '2027-01-06'), { sipLast: '2027-01-06' });
});
test('past gains use amounts and the April financial year', () => {
  const g = L.gains([{ closed: true, type: 'stock', fromIpo: true, invested: 100, received: 150, startDate: '2024-03-01', closedOn: '2026-03-31' },
    { closed: true, type: 'mf', invested: 100, currentValue: 90 }, { type: 'fd', invested: 5 }], '2026-12-29');
  assert.deepStrictEqual(g.map(x => [x.group, x.year, x.gain]), [['IPOs', 'FY 2025-26', 50], ['Mutual funds', 'Date not set', -10]]);
});
test('part sale divides units and cost', () => {
  const two = L.split({ type: 'stock', units: 10, invested: 1000, currentValue: '' }, 4, '2026-12-29', 600);
  assert.deepStrictEqual([two.sold.units, two.sold.invested, two.sold.received, two.rest.units, two.rest.invested], [4, 400, 600, 6, 600]);
  assert.throws(() => L.split({ units: 10 }, 10, '2026-12-29', 1));
});
