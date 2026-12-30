/* Pure calculations, shared by Apps Script and the Node tests. */
var Logic = (function () {
  var TYPES = { account: 'Bank balance', rd: 'Recurring deposit', fd: 'Fixed deposit', bond: 'Bond', mf: 'Mutual fund', stock: 'Stock', ipo: 'IPO (pending)', ppf: 'PPF', epf: 'EPF', gold: 'Gold', other: 'Other' };
  var STEP = { maturity: 0, monthly: 1, quarterly: 3, halfyearly: 6, yearly: 12 };
  var DAY = 86400000;
  function parse(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3])) : null; }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function days(a, b) { return Math.round((parse(b) - parse(a)) / DAY); }
  function addMonths(s, n, day) {
    var d = parse(s), first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
    var last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    first.setUTCDate(Math.min(day || d.getUTCDate(), last));
    return iso(first);
  }
  function num(v) { return v === '' || v === null || v === undefined || !isFinite(v) ? null : Number(v); }

  /* RD instalment dates up to `on`: first on the start date, later ones on payDay of each month. */
  function instalments(h, on) {
    var out = [];
    if (!parse(h.startDate)) return out;
    var months = parse(h.maturityDate) ? (parse(h.maturityDate).getUTCFullYear() - parse(h.startDate).getUTCFullYear()) * 12 + parse(h.maturityDate).getUTCMonth() - parse(h.startDate).getUTCMonth() : 600;
    for (var i = 0; i < months; i++) {
      var date = i === 0 ? h.startDate : addMonths(h.startDate, i, num(h.payDay));
      if (date > on) break;
      out.push(date);
    }
    return out;
  }

  function invested(h, on) {
    if (h.closed && parse(h.closedOn)) on = h.closedOn;
    if (h.type === 'rd' && num(h.monthly) !== null) return instalments(h, on).length * num(h.monthly);
    return num(h.invested);
  }

  function value(h, on) {
    if (h.closed && num(h.received) !== null) return num(h.received);
    var p = num(h.invested), r = num(h.rate), m = num(h.maturityAmount);
    var end = parse(h.maturityDate) && h.maturityDate < on ? h.maturityDate : on;
    if (h.type === 'rd' && num(h.monthly) !== null) {
      return Math.round(instalments(h, end).reduce(function (sum, d) {
        return sum + num(h.monthly) * Math.pow(1 + (r || 0) / 400, 4 * days(d, end) / 365);
      }, 0));
    }
    if ((h.type === 'mf' || h.type === 'stock') && num(h.units) !== null && num(h.price) !== null) return Math.round(num(h.units) * num(h.price));
    if ((h.type === 'fd' || h.type === 'bond') && (h.payout || 'maturity') === 'maturity' && p !== null && parse(h.startDate) && end > h.startDate) {
      if (m !== null && parse(h.maturityDate) && p > 0) return Math.round(p * Math.pow(m / p, days(h.startDate, end) / days(h.startDate, h.maturityDate)));
      if (r !== null) return Math.round(p * Math.pow(1 + r / 400, 4 * days(h.startDate, end) / 365));
    }
    var c = num(h.currentValue);
    return c !== null ? c : p || 0;
  }

  /* One monthly SIP instalment that is due, as the fields to change; null if none. */
  function sip(h, on) {
    var amount = num(h.monthly), day = num(h.payDay);
    if (h.type !== 'mf' || h.closed || !(amount > 0) || !(day >= 1 && day <= 31)) return null;
    /* First sight: the figures entered already include past instalments. */
    if (!parse(h.sipLast)) return { sipLast: on };
    var due = addMonths(h.sipLast, 0, day);
    if (due <= h.sipLast) due = addMonths(h.sipLast, 1, day);
    if (due > on) return null;
    var units = num(h.units), change = { sipLast: due, invested: (num(h.invested) || 0) + amount };
    if (units !== null && h.amfiCode) {
      /* Wait for a NAV dated on or after the instalment. 0.005% stamp duty buys no units. */
      if (!(num(h.price) > 0) || !(h.priceDate >= due)) return null;
      change.units = Math.round((units + amount * 0.99995 / num(h.price)) * 1000) / 1000;
    } else change.currentValue = (num(h.currentValue) || num(h.invested) || 0) + amount;
    return change;
  }

  /* With periodic interest, only the principal comes back at maturity. */
  function maturityAmount(h) {
    if ((h.type === 'bond' || h.type === 'fd') && STEP[h.payout]) return num(h.invested) || 0;
    var m = num(h.maturityAmount);
    if (m !== null) return m;
    return value(h, h.maturityDate);
  }

  function counted(h) { return !h.closed && h.type !== 'ipo'; }

  function events(list, on, horizon) {
    var out = [];
    list.filter(counted).forEach(function (h) {
      if (!parse(h.maturityDate)) return;
      var left = days(on, h.maturityDate);
      if (left <= horizon) out.push({ id: h.id, name: h.name, kind: 'maturity', date: h.maturityDate, days: left, amount: maturityAmount(h) });
      var step = STEP[h.payout], p = num(h.invested), r = num(h.rate);
      if (!step || p === null || r === null) return;
      for (var i = 0; i < 600; i++) {
        var date = addMonths(h.maturityDate, -i * step), d = days(on, date);
        if (d < 0 || (parse(h.startDate) && date <= h.startDate)) break;
        if (d <= horizon) out.push({ id: h.id, name: h.name, kind: 'interest', date: date, days: d, amount: Math.round(p * r * step / 1200) });
      }
    });
    return out.sort(function (a, b) { return a.date.localeCompare(b.date); });
  }

  function gainGroup(h) {
    if (h.fromIpo === true || String(h.fromIpo).toLowerCase() === 'true') return 'IPOs';
    return { stock: 'Stocks', ipo: 'IPOs', mf: 'Mutual funds', bond: 'Bonds', fd: 'Deposits', rd: 'Deposits' }[h.type] || 'Other';
  }

  /* Indian financial year, April to March. */
  function financialYear(date) {
    if (!parse(date)) return 'Date not set';
    var y = +date.slice(0, 4) - (+date.slice(5, 7) < 4 ? 1 : 0);
    return 'FY ' + y + '-' + String(y + 1).slice(2);
  }

  /* Closed entries with both amounts. Older ones may only have the final figure in currentValue. */
  function gains(list, on) {
    return list.filter(function (h) { return h.closed; }).map(function (h) {
      var put = invested(h, on), got = num(h.received) !== null ? num(h.received) : num(h.currentValue);
      if (!(put > 0) || got === null) return null;
      var held = parse(h.startDate) && parse(h.closedOn) ? days(h.startDate, h.closedOn) : null;
      /* A yearly rate is only meaningful for one lump sum held a year or more. */
      var yearly = held >= 365 && !(num(h.monthly) > 0) && got > 0 ? (Math.pow(got / put, 365 / held) - 1) * 100 : null;
      return { id: h.id, name: h.name, group: gainGroup(h), closedOn: h.closedOn || '', year: financialYear(h.closedOn), invested: put, received: got, gain: got - put, pct: (got - put) / put * 100, days: held, yearly: yearly };
    }).filter(Boolean).sort(function (a, b) { return b.closedOn.localeCompare(a.closedOn); });
  }

  /* What to expect back on closing at maturity, including interest already paid out. */
  function expectedReceipt(h, on) {
    if (!parse(h.maturityDate) || h.maturityDate > on) return value(h, on);
    var total = maturityAmount(h);
    if (STEP[h.payout] && num(h.rate) !== null && parse(h.startDate)) total += (num(h.invested) || 0) * num(h.rate) / 100 * days(h.startDate, h.maturityDate) / 365;
    return Math.round(total);
  }

  /* Divides a holding when part is sold. `part` is units if the holding has them, else invested rupees. */
  function split(h, part, date, received) {
    var units = num(h.units), whole = units !== null ? units : num(h.invested);
    if (!(part > 0) || !(part < whole)) throw new Error('The part sold must be more than zero and less than the whole.');
    var share = part / whole, two = function (v, f) { return num(v) === null ? '' : Math.round(num(v) * f * 1000) / 1000; };
    var piece = function (f) { return { units: two(h.units, f), invested: two(h.invested, f), currentValue: two(h.currentValue, f) }; };
    return {
      sold: Object.assign({}, h, piece(share), { closed: true, closedOn: date, received: received, monthly: '', payDay: '' }),
      rest: Object.assign({}, h, piece(1 - share))
    };
  }

  function summary(list, on) {
    var total = 0, base = 0, baseValue = 0, byType = {};
    list.filter(counted).forEach(function (h) {
      var v = value(h, on), p = invested(h, on);
      total += v;
      byType[TYPES[h.type] || 'Other'] = (byType[TYPES[h.type] || 'Other'] || 0) + v;
      if (h.type !== 'account' && p !== null) { base += p; baseValue += v; }
    });
    return {
      total: total, gain: baseValue - base, gainPct: base ? (baseValue - base) / base * 100 : null,
      byType: Object.keys(byType).map(function (k) { return { label: k, value: byType[k] }; }).sort(function (a, b) { return b.value - a.value; })
    };
  }

  /* AMFI NAVAll.txt: code or ISIN, NAV and date (28-Dec-2026) last, separated by ';'. */
  function parseNav(text, codes) {
    var want = {}, out = {}, months = 'JanFebMarAprMayJunJulAugSepOctNovDec';
    codes.forEach(function (c) { want[String(c)] = true; });
    text.split('\n').forEach(function (line) {
      var f = line.trim().split(';');
      var key = want[f[0]] ? f[0] : f[1];
      if (f.length < 6 || !want[key]) return;
      var nav = Number(f[f.length - 2]), m = /^(\d\d)-(\w{3})-(\d{4})$/.exec(f[f.length - 1]);
      if (!(nav > 0) || !m) return;
      var month = months.indexOf(m[2]) / 3 + 1;
      out[key] = { price: nav, date: m[3] + '-' + ('0' + month).slice(-2) + '-' + m[1] };
    });
    return out;
  }

  return { TYPES: TYPES, STEP: STEP, parse: parse, days: days, addMonths: addMonths, invested: invested, value: value, sip: sip, gains: gains, expectedReceipt: expectedReceipt, split: split, maturityAmount: maturityAmount, events: events, summary: summary, parseNav: parseNav };
})();
if (typeof module !== 'undefined') module.exports = Logic;
