/* Pure calculations. Works in the browser (window.Logic) and in Node (require). */
(function (root) {
  'use strict';
  const TYPES = {
    account: 'Bank account', fd: 'Fixed deposit', rd: 'Recurring deposit', bond: 'Bond',
    stock: 'Stocks', mf: 'Mutual fund', pf: 'PPF / EPF', gold: 'Gold', cash: 'Cash', other: 'Other'
  };
  const FREQ = { maturity: 0, monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 };
  const DAY = 86400000;

  const parse = s => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
    const [y, m, d] = s.split('-').map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCMonth() === m - 1 ? t : null;
  };
  const iso = d => d.toISOString().slice(0, 10);
  const today = () => {
    const n = new Date();
    return iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())));
  };
  const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / DAY);
  /* Month arithmetic that clamps to month end (31 Jan + 1 month = 28/29 Feb). */
  const addMonths = (date, n) => {
    const d = parse(date);
    const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
    const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(d.getUTCDate(), last));
    return iso(first);
  };
  const num = v => (v === '' || v == null || !isFinite(v) ? null : Number(v));

  /* Cumulative deposit value, compounded quarterly (usual for Indian bank FDs). */
  const compound = (p, rate, from, to) =>
    p * Math.pow(1 + rate / 400, 4 * Math.max(0, daysBetween(from, to)) / 365);

  const isCumulativeFd = h => h.type === 'fd' && (h.payout || 'maturity') === 'maturity';

  function maturityAmount(h) {
    if (num(h.maturityAmount) != null) return num(h.maturityAmount);
    const p = num(h.invested), r = num(h.rate);
    if (isCumulativeFd(h) && p != null && r != null && parse(h.startDate) && parse(h.maturityDate))
      return Math.round(compound(p, r, h.startDate, h.maturityDate));
    if ((h.type === 'bond' || h.type === 'fd') && p != null) return p;
    return num(h.currentValue) ?? p ?? 0;
  }

  function currentValue(h, on = today()) {
    if (num(h.currentValue) != null) return num(h.currentValue);
    const p = num(h.invested) ?? 0, r = num(h.rate);
    if (isCumulativeFd(h) && r != null && parse(h.startDate)) {
      const end = parse(h.maturityDate) && h.maturityDate < on ? h.maturityDate : on;
      return Math.round(compound(p, r, h.startDate, end));
    }
    return p;
  }

  const active = list => list.filter(h => !h.closed);

  function totals(list, on) {
    let value = 0, invested = 0, gainBase = 0, gainValue = 0;
    for (const h of active(list)) {
      const v = currentValue(h, on);
      value += v;
      invested += num(h.invested) ?? v;
      /* Balances and cash are not investments, so they stay out of gain. */
      if (h.type !== 'account' && h.type !== 'cash' && num(h.invested) != null) {
        gainBase += num(h.invested); gainValue += v;
      }
    }
    const gain = gainValue - gainBase;
    return { value, invested, gain, gainPct: gainBase ? gain / gainBase * 100 : null };
  }

  function groupBy(list, key, on) {
    const map = new Map();
    for (const h of active(list)) {
      const k = key === 'type' ? TYPES[h.type] || 'Other' : (h[key] || '').trim() || 'Not set';
      map.set(k, (map.get(k) || 0) + currentValue(h, on));
    }
    return [...map].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }

  /* Maturities (including overdue ones not yet closed) and interest payouts. */
  function events(list, on = today(), horizonDays = 365) {
    const out = [];
    for (const h of active(list)) {
      if (!parse(h.maturityDate)) continue;
      const days = daysBetween(on, h.maturityDate);
      if (days <= horizonDays)
        out.push({ kind: 'maturity', date: h.maturityDate, days, amount: maturityAmount(h), holding: h });
      const step = FREQ[h.payout] || 0, r = num(h.rate), p = num(h.invested);
      if (!step || r == null || p == null) continue;
      /* Coupon dates are counted back from maturity. */
      for (let i = 0; i < 1200; i++) {
        const date = addMonths(h.maturityDate, -i * step);
        const d = daysBetween(on, date);
        if (d < 0 || (parse(h.startDate) && date <= h.startDate)) break;
        if (d <= horizonDays)
          out.push({ kind: 'payout', date, days: d, amount: Math.round(p * r / 100 * step / 12), holding: h });
      }
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  }

  /* Market-linked and balance values go out of date. */
  const stale = (list, on = today(), limit = 30) => active(list).filter(h =>
    ['account', 'stock', 'mf', 'gold', 'cash', 'pf'].includes(h.type) &&
    parse(h.updatedOn) && daysBetween(h.updatedOn, on) > limit);

  const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');

  function toICS(evts, stamp = new Date()) {
    const dt = s => s.replace(/-/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//savings-tracker//EN'];
    for (const e of evts) {
      const what = e.kind === 'maturity' ? 'matures' : 'interest due';
      lines.push('BEGIN:VEVENT',
        `UID:${e.holding.id}-${e.kind}-${dt(e.date)}@savings-tracker`,
        `DTSTAMP:${stamp.toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
        `DTSTART;VALUE=DATE:${dt(e.date)}`,
        `SUMMARY:${icsText(`${e.holding.name} ${what} (Rs ${e.amount})`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Reminder',
        `TRIGGER:-P${e.kind === 'maturity' ? 7 : 1}D`, 'END:VALARM', 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  function toCSV(list, on) {
    const cols = ['name', 'type', 'institution', 'owner', 'invested', 'currentValue', 'rate', 'startDate', 'maturityDate', 'maturityAmount', 'payout', 'closed', 'notes'];
    const cell = v => {
      let s = v == null ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s) && isNaN(Number(s))) s = "'" + s; // spreadsheet formula injection
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return [cols.join(','), ...list.map(h => cols.map(c => cell(
      c === 'type' ? TYPES[h.type] : c === 'currentValue' ? currentValue(h, on) : h[c])).join(','))].join('\n');
  }

  /* Validates an imported backup; keeps only known fields. */
  function cleanData(raw) {
    if (!raw || !Array.isArray(raw.holdings)) throw new Error('This is not a savings tracker backup.');
    const text = (v, n = 200) => (typeof v === 'string' ? v.slice(0, n) : '');
    const holdings = raw.holdings.map((h, i) => {
      if (!h || !text(h.name)) throw new Error(`Entry ${i + 1} has no name.`);
      return {
        id: /^[\w-]{1,60}$/.test(h.id) ? h.id : `imp-${i}-${Date.now()}`,
        name: text(h.name), type: Object.hasOwn(TYPES, h.type) ? h.type : 'other',
        institution: text(h.institution), owner: text(h.owner), notes: text(h.notes, 2000),
        invested: num(h.invested), currentValue: num(h.currentValue), rate: num(h.rate),
        maturityAmount: num(h.maturityAmount),
        startDate: parse(h.startDate) ? h.startDate : '', maturityDate: parse(h.maturityDate) ? h.maturityDate : '',
        updatedOn: parse(h.updatedOn) ? h.updatedOn : '',
        payout: Object.hasOwn(FREQ, h.payout) ? h.payout : 'maturity', closed: h.closed === true
      };
    });
    const history = (Array.isArray(raw.history) ? raw.history : [])
      .filter(s => s && parse(s.date) && num(s.value) != null)
      .map(s => ({ date: s.date, value: num(s.value) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return { version: 1, holdings, history };
  }

  const api = { TYPES, parse, today, daysBetween, addMonths, maturityAmount, currentValue, totals, groupBy, events, stale, toICS, toCSV, cleanData };
  if (typeof module !== 'undefined') module.exports = api; else root.Logic = api;
})(this);
