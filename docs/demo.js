/* Made-up figures for trying the screens. Nothing here is saved. */
window.Demo = function () {
  const on = new Date().toISOString().slice(0, 10), m = (n, d) => Logic.addMonths(on, n, d);
  let i = 0;
  const h = (type, name, institution, x) => ({ id: 'demo' + ++i, type, name, institution, payout: 'maturity', closed: false, startDate: '', maturityDate: '', invested: '', currentValue: '', rate: '', notes: '', ...x });
  const holdings = [
    h('account', 'Salary account', 'North Bank', { currentValue: 184000 }),
    h('fd', '2-year deposit', 'North Bank', { invested: 400000, rate: 7.1, startDate: m(-22), maturityDate: m(2) }),
    h('fd', 'Tax saver deposit', 'River Bank', { invested: 150000, rate: 6.8, startDate: m(-30), maturityDate: m(30) }),
    h('rd', 'Monthly deposit', 'River Bank', { monthly: 15000, payDay: 5, rate: 6.6, startDate: m(-14), maturityDate: m(10) }),
    h('bond', 'Housing finance bond', 'Cedar Finance', { invested: 200000, rate: 10, payout: 'quarterly', startDate: m(-7), maturityDate: m(17) }),
    h('mf', 'Small cap fund', 'Maple AMC', { invested: 180000, currentValue: 214000, startDate: m(-18) }),
    h('mf', 'Flexi cap fund', 'Oak AMC', { invested: 120000, currentValue: 113500, startDate: m(-12) }),
    h('stock', 'Sample Industries', 'Demo Broker', { invested: 90000, currentValue: 108000 }),
    h('ppf', 'PPF', 'North Bank', { invested: 300000, currentValue: 352000, rate: 7.1 }),
    h('gold', 'Gold bonds', 'Demo Broker', { invested: 100000, currentValue: 141000 })
  ];
  holdings.push(
    h('stock', 'Sample IPO shares', 'Demo Broker', { invested: 15000, received: 23800, closed: true, fromIpo: true, startDate: m(-20), closedOn: m(-19) }),
    h('fd', 'Old deposit', 'North Bank', { invested: 100000, received: 114200, closed: true, startDate: m(-30), closedOn: m(-6) }),
    h('mf', 'Old sector fund', 'Oak AMC', { invested: 50000, received: 46500, closed: true, startDate: m(-14), closedOn: m(-2) }));
  const total = Logic.summary(holdings, on).total;
  const history = Array.from({ length: 19 }, (_, k) => ({ date: m(k - 18), value: Math.round(total * (0.62 + 0.38 * k / 18 + (k === 18 ? 0 : Math.sin(k * 1.7) * 0.014))) }));
  return { holdings, history, settings: { goal: 3000000, goalDate: m(18) } };
};
