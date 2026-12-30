(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const app = $('#app'), dlg = $('#dlg');
  const store = {
    get: (k, d) => { try { return JSON.parse(localStorage.getItem('st-' + k)) ?? d; } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem('st-' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  const CARDS = { trend: 'Net worth over time', split: 'Where the money is', due: 'Due next', flow: 'Money coming back, next 12 months', inst: 'By bank or issuer', returns: 'Returns', goal: 'Goal' };
  const WIDE = ['trend', 'flow'];
  const COLOR = { account: 1, rd: 2, fd: 3, bond: 5, mf: 4, stock: 6, ppf: 7, gold: 8 };
  const color = t => `var(--c${COLOR[t] || 0})`;

  let data = null, demo = false, busy = false, tab = 'overview', range = 12, month = '';
  let filter = { q: '', type: '', inst: '', status: 'open', before: '' };
  let layout = store.get('layout', { order: Object.keys(CARDS), hidden: [] });
  layout.order = [...layout.order.filter(k => CARDS[k]), ...Object.keys(CARDS).filter(k => !layout.order.includes(k))];
  let customising = false;
  const conf = () => ({ clientId: store.get('clientId', '') || window.CONFIG?.clientId || '', sheetId: store.get('sheetId', '') });

  const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const full = v => inr.format(v);
  const short = v => Math.abs(v) >= 1e7 ? `₹${+(v / 1e7).toFixed(2)} Cr` : Math.abs(v) >= 1e5 ? `₹${+(v / 1e5).toFixed(2)} L` : full(v);
  const money = (v, f = full) => `<span class="money">${f(v)}</span>`;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const day = (s, o) => new Date(s + 'T00:00:00Z').toLocaleDateString('en-IN', { timeZone: 'UTC', ...(o || { day: 'numeric', month: 'short', year: 'numeric' }) });
  const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const tipAttr = (label, v) => `data-tip="${esc(label)}${store.get('private') ? '' : ': ' + full(v)}"`;

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(t.timer); t.timer = setTimeout(() => { t.hidden = true; }, 5000); }
  function theme(t) { document.documentElement.dataset.theme = t; store.set('theme', t); }
  theme(store.get('theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));

  const view = () => data.holdings.filter(h =>
    (!filter.type || h.type === filter.type) && (!filter.inst || h.institution === filter.inst) &&
    (!filter.q || (h.name + ' ' + h.institution + ' ' + h.notes).toLowerCase().includes(filter.q.toLowerCase())) &&
    (filter.status === 'all' || (filter.status === 'closed') === h.closed) &&
    (!filter.before || (h.maturityDate && h.maturityDate <= filter.before)));
  /* Closed entries count as zero, so showing them never inflates totals. */
  const filtered = () => filter.type || filter.inst || filter.q || filter.before || filter.status !== 'open';

  function areaChart(points) {
    if (points.length < 2) return '<p class="muted">The trend appears after two days of history.</p>';
    const W = Math.max(320, Math.min(innerWidth - 70, 1130)), H = 220;
    const vals = points.map(p => p.value), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo || hi || 1) * 0.15;
    const span = Logic.days(points[0].date, points.at(-1).date) || 1;
    const x = p => Logic.days(points[0].date, p.date) / span * (W - 16) + 8;
    const y = v => 12 + (1 - (v - (lo - pad)) / (hi - lo + 2 * pad)) * (H - 40);
    const line = points.map(p => `${x(p)},${y(p.value)}`).join(' ');
    return `<svg class="chart" viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--c1)" stop-opacity=".35"/><stop offset="1" stop-color="var(--c1)" stop-opacity="0"/></linearGradient></defs>
      <path d="M8,${H - 28} L${line.replace(/ /g, ' L')} L${x(points.at(-1))},${H - 28}Z" fill="url(#g)"/>
      <polyline points="${line}" fill="none" stroke="var(--c1)" stroke-width="2.5" stroke-linejoin="round"/>
      ${points.map(p => `<circle cx="${x(p)}" cy="${y(p.value)}" r="${points.length > 40 ? 2 : 4}" fill="var(--c1)" ${tipAttr(day(p.date), p.value)}/>`).join('')}
      <text x="8" y="${H - 8}">${day(points[0].date)}</text><text x="${W - 8}" y="${H - 8}" text-anchor="end">${day(points.at(-1).date)}</text>
      <text class="money" x="8" y="10">High ${short(hi)} · Low ${short(lo)}</text></svg>`;
  }

  function donut(list) {
    const on = today(), by = new Map();
    list.filter(h => !h.closed && h.type !== 'ipo').forEach(h => by.set(h.type, (by.get(h.type) || 0) + Logic.value(h, on)));
    const rows = [...by].filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]), total = rows.reduce((a, r) => a + r[1], 0);
    if (!total) return '<p class="muted">Nothing to show.</p>';
    let angle = -Math.PI / 2;
    const pt = (a, r) => `${100 + r * Math.cos(a)},${100 + r * Math.sin(a)}`;
    const arcs = rows.map(([type, v]) => {
      const a = angle, b = angle + Math.min(v / total, 0.9999) * Math.PI * 2; angle = b;
      const big = b - a > Math.PI ? 1 : 0;
      return `<path d="M${pt(a, 95)} A95 95 0 ${big} 1 ${pt(b, 95)} L${pt(b, 62)} A62 62 0 ${big} 0 ${pt(a, 62)}Z" fill="${color(type)}" stroke="var(--card)" stroke-width="2" data-type="${esc(type)}" ${tipAttr(Logic.TYPES[type] || 'Other', v)}/>`;
    }).join('');
    return `<div class="donut"><svg viewBox="0 0 200 200">${arcs}<text x="100" y="105" text-anchor="middle" class="money" style="font-size:18px;font-weight:700;fill:var(--ink)">${short(total)}</text></svg>
      <div class="legend">${rows.map(([type, v]) => `<button data-type="${esc(type)}"><i class="dot" style="background:${color(type)}"></i>${esc(Logic.TYPES[type] || 'Other')}<b>${(v / total * 100).toFixed(1)}%</b></button>`).join('')}</div></div>`;
  }

  const dueRow = e => `<div class="due" data-edit="${esc(e.id)}"><div class="date"><b>${day(e.date, { day: '2-digit' })}</b>${day(e.date, { month: 'short' })}</div>
    <div class="grow"><div>${esc(e.name)}</div><small class="${e.days < 0 ? 'bad' : e.days <= 30 ? 'warn' : 'muted'}">${e.kind === 'maturity' ? 'Matures' : 'Interest'} · ${e.days < 0 ? '⚠ ' + -e.days + ' days ago' : e.days === 0 ? 'today' : 'in ' + e.days + ' days'}</small></div>
    <div class="amt">${money(e.amount)}</div></div>`;

  function flow(events) {
    const start = today().slice(0, 7) + '-01';
    const months = Array.from({ length: 12 }, (_, i) => Logic.addMonths(start, i).slice(0, 7));
    const sum = (m, k) => events.filter(e => e.date.startsWith(m) && e.kind === k).reduce((a, e) => a + e.amount, 0);
    const max = Math.max(1, ...months.map(m => sum(m, 'maturity') + sum(m, 'interest')));
    const bars = months.map((m, i) => {
      const a = sum(m, 'maturity') / max * 130, b = sum(m, 'interest') / max * 130, x = i * 50 + 10;
      return `<g data-month="${m}" style="cursor:pointer" ${tipAttr(day(m + '-01', { month: 'long', year: 'numeric' }), sum(m, 'maturity') + sum(m, 'interest'))}>
        <rect x="${x - 8}" y="0" width="46" height="165" fill="${month === m ? 'var(--line)' : 'transparent'}" rx="8"/>
        ${a ? `<rect x="${x}" y="${140 - a}" width="30" height="${a}" rx="4" fill="var(--c1)"/>` : ''}
        ${b ? `<rect x="${x}" y="${140 - a - (a ? 2 : 0) - Math.max(b, 3)}" width="30" height="${Math.max(b, 3)}" rx="2" fill="var(--c2)"/>` : ''}
        <text x="${x + 15}" y="158" text-anchor="middle">${day(m + '-01', { month: 'short' })}</text></g>`;
    }).join('');
    const picked = events.filter(e => month && e.date.startsWith(month));
    return `<small class="muted"><i class="dot" style="display:inline-block;background:var(--c1)"></i> Maturity &nbsp; <i class="dot" style="display:inline-block;background:var(--c2)"></i> Interest · tap a month</small>
      <svg class="chart" viewBox="0 0 600 168">${bars}</svg>${month ? picked.map(dueRow).join('') || '<p class="muted">Nothing that month.</p>' : ''}`;
  }

  function bars(rows) {
    const max = Math.max(1, ...rows.map(r => r[1]));
    return rows.map(([label, v]) => `<div class="row" ${tipAttr(label, v)}><span>${esc(label)}</span><span class="track"><i style="width:${v / max * 100}%"></i></span>${money(v, short)}</div>`).join('') || '<p class="muted">Nothing to show.</p>';
  }

  function cardBody(key, list, events) {
    const on = today();
    if (key === 'trend') {
      const current = { date: on, value: Logic.summary(data.holdings, on).total };
      const from = range ? Logic.addMonths(on, -range) : '';
      const points = [...data.history.filter(p => p.date < on && p.date >= from), current];
      return `${filtered() ? '<small class="muted">History covers all savings, so filters do not apply here.</small>' : ''}${areaChart(points)}`;
    }
    if (key === 'split') return donut(list);
    if (key === 'due') return events.filter(e => e.days <= 90).slice(0, 6).map(dueRow).join('') || '<p class="muted">Nothing in the next 90 days.</p>';
    if (key === 'flow') return flow(events);
    if (key === 'inst') {
      const by = new Map();
      list.filter(h => !h.closed && h.type !== 'ipo').forEach(h => { const k = h.institution || 'Not set'; by.set(k, (by.get(k) || 0) + Logic.value(h, on)); });
      return bars([...by].sort((a, b) => b[1] - a[1]));
    }
    if (key === 'returns') {
      const rows = list.filter(h => !h.closed && !['account', 'ipo'].includes(h.type))
        .map(h => ({ h, p: Logic.invested(h, on) })).filter(r => r.p > 0)
        .map(r => ({ h: r.h, g: Logic.value(r.h, on) - r.p, pct: (Logic.value(r.h, on) - r.p) / r.p * 100 })).sort((a, b) => b.pct - a.pct);
      const max = Math.max(1, ...rows.map(r => Math.abs(r.pct)));
      return rows.map(r => `<div class="row" data-edit="${esc(r.h.id)}" ${tipAttr(r.h.name, r.g)}><span>${esc(r.h.name)}</span><span class="track"><i style="width:${Math.abs(r.pct) / max * 100}%;background:var(${r.g < 0 ? '--bad' : '--good'})"></i></span><span class="${r.g < 0 ? 'bad' : 'good'}">${r.g < 0 ? '▼' : '▲'} ${Math.abs(r.pct).toFixed(1)}%</span></div>`).join('') || '<p class="muted">Nothing to show.</p>';
    }
    const goal = Number(data.settings.goal) || 0, total = Logic.summary(data.holdings, on).total;
    if (!goal) return '<p class="muted">Set a target and watch your progress.</p><button data-act="goal">Set a goal</button>';
    const when = String(data.settings.goalDate || ''), months = Logic.parse(when) ? Math.ceil(Logic.days(on, when) / 30.44) : 0;
    const pct = Math.min(100, total / goal * 100);
    return `<div style="font-size:34px;font-weight:800">${pct.toFixed(0)}%</div><div class="track" style="height:14px"><i style="width:${pct}%;background:var(--accent)"></i></div>
      <p>${money(total, short)} of ${money(goal, short)}${months > 0 && total < goal ? ` · about ${money((goal - total) / months, short)} a month to reach it by ${day(when)}` : total >= goal ? ' · reached 🎉' : ''}</p><button data-act="goal">Change goal</button>`;
  }

  function overview() {
    const on = today(), list = view(), s = Logic.summary(list, on), events = Logic.events(list, on, 366);
    const soon = events.filter(e => e.days >= 0 && e.days <= 30).reduce((a, e) => a + e.amount, 0);
    const cards = layout.order.filter(k => customising || !layout.hidden.includes(k)).map(k => `<section class="card ${WIDE.includes(k) ? 'wide' : ''}" ${layout.hidden.includes(k) ? 'style="opacity:.45"' : ''}>
      <h2><span>${CARDS[k]}</span>${customising ? `<button data-move="${k}" data-by="-1" aria-label="Move up">↑</button><button data-move="${k}" data-by="1" aria-label="Move down">↓</button><button data-hide="${k}">${layout.hidden.includes(k) ? 'Show' : 'Hide'}</button>`
        : k === 'trend' ? `<span class="seg" style="margin:0">${[[1, '1M'], [6, '6M'], [12, '1Y'], [0, 'All']].map(([v, l]) => `<button data-range="${v}" class="${range === v ? 'on' : ''}">${l}</button>`).join('')}</span>` : ''}</h2>
      ${cardBody(k, list, events)}</section>`).join('');
    return `<div class="hero"><div><small>${filtered() ? 'Selected savings' : 'Total savings'}</small><div class="big">${money(s.total)}</div><small>${list.filter(h => !h.closed).length} holdings</small></div>
      <div class="stat"><div><small>Gain</small><b>${s.gain < 0 ? '▼' : '▲'} ${money(Math.abs(s.gain), short)}</b><small>${s.gainPct === null ? '' : s.gainPct.toFixed(1) + '% on invested'}</small></div>
      <div><small>Next 30 days</small><b>${money(soon, short)}</b><small>coming back to you</small></div></div></div>
      ${data.holdings.filter(h => !h.closed && h.maturityDate && h.maturityDate <= on).map(h => `<p class="card warn" data-edit="${esc(h.id)}" style="cursor:pointer">⚠ ${esc(h.name)} has matured. Tap, then “Sold or matured” to record what you received.</p>`).join('')}
      <div class="grid">${cards}</div><p style="text-align:center"><button data-act="customise">${customising ? 'Done' : 'Customise dashboard'}</button></p>`;
  }

  function holdings() {
    const on = today(), list = view().sort((a, b) => a.closed - b.closed || Logic.value(b, on) - Logic.value(a, on));
    return `<div class="cards">${list.map(h => `<button class="holding ${h.closed ? 'closed' : ''}" style="--k:${color(h.type)}" data-edit="${esc(h.id)}">
      <span class="pill">${esc(Logic.TYPES[h.type] || h.type)}</span>${h.closed ? '<span class="pill">Closed</span>' : ''}${h.type === 'ipo' ? '<span class="pill">Not in total</span>' : ''}
      <div>${esc(h.name)}</div><b class="v">${money(Logic.value(h, on))}</b>
      <small class="muted">${[h.institution && esc(h.institution), h.rate !== '' && h.rate + '%', h.maturityDate && 'matures ' + day(h.maturityDate)].filter(Boolean).join(' · ') || '&nbsp;'}</small></button>`).join('') || '<p class="muted">No holdings match.</p>'}</div>`;
  }

  function welcome() {
    const c = conf();
    return `<div class="welcome"><img src="icon.svg" width="72" alt=""><h1>Savings Tracker</h1><p class="muted">All your savings in one place. Your figures stay in your own Google Sheet.</p>
      <form class="card" id="connect">
        <label>OAuth client ID<input name="clientId" value="${esc(c.clientId)}" placeholder="…apps.googleusercontent.com" required></label>
        <label>Google Sheet link<input name="sheet" value="${esc(c.sheetId)}" placeholder="https://docs.google.com/spreadsheets/d/…" required></label>
        <p><button class="primary" style="width:100%">Sign in with Google</button></p></form>
      <p><button data-act="demo">Explore with sample data</button></p></div>`;
  }

  function render() {
    $('#tip').hidden = true;
    document.body.classList.toggle('private', !!store.get('private'));
    if (!data) { app.innerHTML = welcome(); return; }
    const insts = [...new Set(data.holdings.map(h => h.institution).filter(Boolean))].sort();
    const opt = (v, l, s) => `<option value="${esc(v)}" ${v === s ? 'selected' : ''}>${esc(l)}</option>`;
    app.innerHTML = `<div class="shell"><header class="top"><div class="brand"><img src="icon.svg" alt="">Savings Tracker ${demo ? '<span class="pill">Sample data</span>' : ''}</div>
      <nav class="tabs">${[['overview', 'Overview'], ['holdings', 'Holdings'], ['gains', 'Past gains']].map(([k, l]) => `<button data-tab="${k}" aria-current="${tab === k}">${l}</button>`).join('')}</nav>
      <button data-act="private" title="Hide amounts">${store.get('private') ? '🙈' : '👁'}</button><button data-act="theme" title="Light or dark">◐</button>
      <button data-act="reload" title="Reload from sheet">↻</button><button data-act="out">${demo ? 'Exit' : 'Sign out'}</button><button class="primary" data-act="add">+ Add</button></header>
      <div class="filters"><input type="search" data-f="q" placeholder="Search" value="${esc(filter.q)}" aria-label="Search">
        <select data-f="type" aria-label="Type">${opt('', 'All types', filter.type)}${Object.entries(Logic.TYPES).map(([k, v]) => opt(k, v, filter.type)).join('')}</select>
        <select data-f="inst" aria-label="Bank or issuer">${opt('', 'All banks', filter.inst)}${insts.map(i => opt(i, i, filter.inst)).join('')}</select>
        ${tab === 'gains' ? '' : `<select data-f="status" aria-label="Status">${opt('open', 'Open', filter.status)}${opt('closed', 'Closed', filter.status)}${opt('all', 'Open and closed', filter.status)}</select>
        <label style="flex-direction:row;align-items:center">Matures by<input type="date" data-f="before" value="${esc(filter.before)}"></label>`}
        ${filtered() ? '<button class="ghost" data-act="clear">Clear filters</button>' : ''}</div>
      <main>${tab === 'overview' ? overview() : tab === 'gains' ? pastGains() : holdings()}</main></div>`;
  }

  const FIELDS = [
    ['name', 'Name', 'text', '*'], ['institution', 'Bank, broker or issuer', 'text', '*'],
    ['invested', 'Amount invested (₹)', 'number', 'fd bond mf stock ipo ppf epf gold other'],
    ['monthly', 'Monthly instalment or SIP (₹)', 'number', 'rd mf'], ['payDay', 'Instalment day (1–31)', 'number', 'rd mf'],
    ['currentValue', 'Current value or balance (₹)', 'number', 'account mf stock ppf epf gold other'],
    ['rate', 'Interest rate (% a year)', 'number', 'rd fd bond ppf epf other'],
    ['startDate', 'Start date', 'date', 'rd fd bond mf ipo other'], ['maturityDate', 'Maturity date', 'date', 'rd fd bond ppf other'],
    ['maturityAmount', 'Maturity amount (₹)', 'number', 'rd fd bond'], ['payout', 'Interest paid', 'payout', 'fd bond'],
    ['amfiCode', 'AMFI code or ISIN', 'text', 'mf'], ['ticker', 'Ticker, e.g. NSE:INFY', 'text', 'stock'], ['units', 'Units or shares', 'number', 'mf stock']
  ];

  function openForm(id, past) {
    const old = data.holdings.find(h => h.id === id);
    let type = old?.type || 'fd';
    const input = ([k, label, kind, types]) => {
      const v = esc(old?.[k] ?? '');
      const el = kind === 'payout' ? `<select name="${k}">${[['maturity', 'At maturity'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['halfyearly', 'Half-yearly'], ['yearly', 'Yearly']].map(([o, l]) => `<option value="${o}" ${old?.payout === o ? 'selected' : ''}>${l}</option>`).join('')}</select>`
        : `<input name="${k}" type="${kind}" value="${v}" ${kind === 'number' ? 'step="any" min="0"' : 'maxlength="200"'} ${k === 'name' ? 'required' : ''}>`;
      return `<label data-for="${types}">${label}${el}</label>`;
    };
    dlg.innerHTML = `<form id="entry"><h2>${old ? 'Edit holding' : 'Add a holding'}</h2>
      <div class="types">${Object.entries(Logic.TYPES).map(([k, v]) => `<button type="button" data-pick="${k}">${v}</button>`).join('')}</div><br>
      <div class="form">${FIELDS.map(input).join('')}
      <label class="full">Notes<textarea name="notes" maxlength="2000" placeholder="Never passwords or account numbers">${esc(old?.notes)}</textarea></label>
      <label class="full" style="flex-direction:row;gap:8px"><input type="checkbox" name="closed" ${old?.closed || past ? 'checked' : ''}> Closed or money received</label>
      <label class="shut">Closed on<input name="closedOn" type="date" value="${esc(old?.closedOn)}"></label>
      <label class="shut">Total received (₹)<input name="received" type="number" step="any" min="0" value="${esc(old?.received)}"></label>
      <label class="full" style="flex-direction:row;gap:8px"><input type="checkbox" name="fromIpo" ${old?.fromIpo ? 'checked' : ''}> Came from an IPO</label></div>
      <p class="bad" id="err" role="alert"></p>
      <p style="display:flex;gap:8px">${old ? '<button type="button" id="del" class="bad">Delete</button>' : ''}${old && !old.closed ? '<button type="button" id="shut">Sold or matured…</button>' : ''}<span style="flex:1"></span><button type="button" id="cancel">Cancel</button><button class="primary">Save to sheet</button></p></form>`;
    const form = $('#entry');
    const pick = t => {
      type = t;
      form.querySelectorAll('[data-pick]').forEach(b => b.classList.toggle('on', b.dataset.pick === t));
      form.querySelectorAll('[data-for]').forEach(l => { l.hidden = l.dataset.for !== '*' && !l.dataset.for.split(' ').includes(t); });
    };
    pick(type);
    const shut = () => form.querySelectorAll('.shut').forEach(l => { l.hidden = !form.elements.closed.checked; });
    form.elements.closed.onchange = shut;
    shut();
    if (old && !old.closed) $('#shut').onclick = () => openClose(old);
    form.onclick = e => { if (e.target.dataset.pick) pick(e.target.dataset.pick); };
    $('#cancel').onclick = () => dlg.close();
    if (old) $('#del').onclick = () => { if (confirm(`Delete "${old.name}" from the sheet?`)) write('Deleting from your sheet…', () => Sheets.remove(old.id), () => { data.holdings = data.holdings.filter(h => h !== old); }); };
    form.onsubmit = e => {
      e.preventDefault();
      const h = { id: old?.id || '', type, closed: form.elements.closed.checked, notes: form.elements.notes.value, fromIpo: form.elements.fromIpo.checked };
      h.closedOn = h.closed ? form.elements.closedOn.value : '';
      h.received = h.closed && form.elements.received.value !== '' ? Number(form.elements.received.value) : '';
      for (const [k, , kind] of FIELDS) {
        const el = form.elements[k], shown = !el.closest('[data-for]').hidden;
        h[k] = !shown ? '' : kind === 'number' && el.value !== '' ? Number(el.value) : el.value.trim();
      }
      h.ticker = h.ticker.toUpperCase();
      h.amfiCode = h.amfiCode.toUpperCase();
      if (!h.name) { $('#err').textContent = 'Enter a name.'; return; }
      if (h.startDate && h.maturityDate && h.maturityDate <= h.startDate) { $('#err').textContent = 'Maturity date must be after the start date.'; return; }
      write('Saving to your sheet…', () => Sheets.save(h), () => {
        const i = data.holdings.findIndex(x => x.id === h.id && h.id);
        if (i < 0) data.holdings.push({ price: '', priceDate: '', ...h, id: 'demo' + Date.now() }); else data.holdings[i] = { ...data.holdings[i], ...h };
      });
    };
    dlg.showModal();
  }

  function openClose(h) {
    const on = today(), matured = h.maturityDate && h.maturityDate <= on;
    const partial = ['stock', 'mf'].includes(h.type), byUnits = h.units !== '' && h.units !== undefined;
    dlg.innerHTML = `<form id="closeForm" class="form"><h2 class="full">Close “${esc(h.name)}”</h2>
      <label>Date sold or matured<input name="date" type="date" max="${on}" value="${matured ? h.maturityDate : on}" required></label>
      <label>Total received (₹)<input name="amount" type="number" step="any" min="0" value="${Logic.expectedReceipt(h, on)}" required></label>
      ${partial ? `<label class="full">Sold only part? ${byUnits ? `Units or shares sold (you hold ${esc(h.units)})` : `Invested amount of the part sold (of ${esc(h.invested)})`}<input name="part" type="number" step="any" min="0" placeholder="Leave empty if you sold everything"></label>` : ''}
      <p class="muted full">Check the amount against your bank or broker. Include any interest paid out earlier.</p>
      <p class="bad full" id="err" role="alert"></p>
      <p class="full"><button class="primary">Move to past gains</button> <button type="button" id="cancel">Cancel</button></p></form>`;
    $('#cancel').onclick = () => dlg.close();
    $('#closeForm').onsubmit = e => {
      e.preventDefault();
      const f = e.target.elements, date = f.date.value, received = Number(f.amount.value), part = f.part?.value ? Number(f.part.value) : 0;
      const whole = byUnits ? Number(h.units) : Number(h.invested);
      if (part && part !== whole) {
        let two;
        try { two = Logic.split(h, part, date, received); } catch (x) { $('#err').textContent = x.message; return; }
        write('Moving to past gains…', () => Sheets.split(two.rest, two.sold), () => { data.holdings.splice(data.holdings.indexOf(h), 1, two.rest, { ...two.sold, id: 'demo' + Date.now() }); });
      } else {
        const next = { ...h, closed: true, closedOn: date, received };
        write('Moving to past gains…', () => Sheets.save({ id: h.id, closed: true, closedOn: date, received }), () => { data.holdings[data.holdings.indexOf(h)] = next; });
      }
    };
    if (!dlg.open) dlg.showModal();
  }

  function pastGains() {
    const rows = Logic.gains(data.holdings.filter(h => (!filter.type || h.type === filter.type) && (!filter.inst || h.institution === filter.inst) &&
      (!filter.q || (h.name + ' ' + h.institution + ' ' + h.notes).toLowerCase().includes(filter.q.toLowerCase()))), today());
    const add = '<button data-act="addPast">+ Add a past investment</button>';
    if (!rows.length) return `<div class="card wide"><h2>No past gains yet</h2><p class="muted">Use “Sold or matured” on a holding, or add one you closed earlier.</p>${add}</div>`;
    const total = k => rows.reduce((a, r) => a + r[k], 0);
    const signed = (v, f) => `<span class="${v < 0 ? 'bad' : 'good'}">${v < 0 ? '▼' : '▲'} ${money(Math.abs(v), f)}</span>`;
    const by = key => {
      const m = new Map();
      rows.forEach(r => m.set(r[key], (m.get(r[key]) || 0) + r.gain));
      const list = [...m].sort((a, b) => key === 'year' ? b[0].localeCompare(a[0]) : b[1] - a[1]), max = Math.max(1, ...list.map(x => Math.abs(x[1])));
      return list.map(([label, v]) => `<div class="row" ${tipAttr(label, v)}><span>${esc(label)}</span><span class="track"><i style="width:${Math.abs(v) / max * 100}%;background:var(${v < 0 ? '--bad' : '--good'})"></i></span>${signed(v, short)}</div>`).join('');
    };
    return `<div class="hero"><div><small>Gain from closed investments, before tax</small><div class="big">${total('gain') < 0 ? '▼' : '▲'} ${money(Math.abs(total('gain')))}</div><small>${rows.length} closed</small></div>
      <div class="stat"><div><small>Invested</small><b>${money(total('invested'), short)}</b></div><div><small>Received</small><b>${money(total('received'), short)}</b></div></div></div>
      <div class="grid"><section class="card"><h2>By financial year</h2>${by('year')}</section><section class="card"><h2>By kind</h2>${by('group')}</section>
      <section class="card wide"><h2><span>Everything closed</span>${add}</h2><div class="scroll"><table><tr><th>Name</th><th>Closed</th><th>Invested</th><th>Received</th><th>Gain</th><th>Held</th><th>Per year</th></tr>
      ${rows.map(r => `<tr data-edit="${esc(r.id)}"><td>${esc(r.name)}<br><small class="muted">${r.group}</small></td><td>${r.closedOn ? day(r.closedOn) : 'Not set'}</td><td>${money(r.invested)}</td><td>${money(r.received)}</td><td>${signed(r.gain)}<br><small class="muted">${r.pct.toFixed(1)}%</small></td><td>${r.days === null ? '—' : r.days < 60 ? r.days + ' days' : Math.round(r.days / 30.44) + ' months'}</td><td>${r.yearly === null ? '—' : r.yearly.toFixed(1) + '%'}</td></tr>`).join('')}</table></div></section></div>`;
  }

  function openGoal() {
    dlg.innerHTML = `<form id="goalForm" class="form"><h2 class="full">Your goal</h2>
      <label>Target amount (₹)<input name="goal" type="number" min="0" step="any" value="${esc(data.settings.goal)}" required></label>
      <label>By (optional)<input name="goalDate" type="date" value="${esc(data.settings.goalDate)}"></label>
      <p class="full"><button class="primary">Save</button> <button type="button" id="cancel">Cancel</button></p></form>`;
    $('#cancel').onclick = () => dlg.close();
    $('#goalForm').onsubmit = e => {
      e.preventDefault();
      const f = e.target.elements, goal = Number(f.goal.value), goalDate = f.goalDate.value;
      write('Saving your goal…', async () => { await Sheets.setSetting('goal', goal); await Sheets.setSetting('goalDate', goalDate); }, () => { data.settings = { goal, goalDate }; });
    };
    dlg.showModal();
  }

  /* Blocks the screen while the sheet is busy, so nothing is pressed twice. */
  const overlay = $('#busy');
  overlay.addEventListener('cancel', e => e.preventDefault());
  function loading(text) {
    $('#busyText').textContent = text;
    if (!text) overlay.close(); else if (!overlay.open) overlay.showModal();
  }
  async function working(text, job) {
    if (busy) return;
    busy = true;
    loading(text);
    try { await job(); } catch (e) { loading(''); await fail(e); } finally { busy = false; loading(''); }
  }

  async function load() { data = await Sheets.load(conf().sheetId); demo = false; render(); }

  /* Sample mode changes memory only; otherwise the sheet is written and then re-read. */
  function write(text, toSheet, toDemo) {
    if (demo) { toDemo(); render(); dlg.close(); return; }
    return working(text, async () => {
      await toSheet();
      /* Closed before re-reading, so a failed refresh cannot lead to saving twice. */
      dlg.close();
      loading('Refreshing your figures…');
      await load();
      toast('Saved');
    });
  }
  async function fail(e) {
    if (dlg.open && $('#err')) $('#err').textContent = e.message;
    if (e.auth) {
      /* The open form stays, so nothing typed is lost. */
      toast('Your session ended. Signing in again…');
      try { await Sheets.signIn(conf().clientId); toast(dlg.open ? 'Signed in. Press Save again.' : 'Signed in. Try again.'); } catch (x) { toast(x.message); }
    } else toast(e.message);
  }

  const actions = {
    add: () => openForm(), addPast: () => openForm('', true), goal: openGoal,
    demo: () => { demo = true; data = Demo(); render(); },
    out: () => { if (!demo) Sheets.signOut(); demo = false; data = null; render(); },
    reload: () => { if (!demo) working('Reloading your sheet…', async () => { await load(); toast('Up to date'); }); },
    theme: () => { theme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); render(); },
    private: () => { store.set('private', !store.get('private')); render(); },
    customise: () => { customising = !customising; render(); },
    clear: () => { filter = { q: '', type: '', inst: '', status: 'open', before: '' }; render(); }
  };

  app.addEventListener('click', e => {
    const t = e.target.closest('[data-act],[data-tab],[data-edit],[data-range],[data-month],[data-type],[data-move],[data-hide]');
    if (!t) return;
    const d = t.dataset;
    if (d.act) return actions[d.act]();
    if (d.edit) return openForm(d.edit);
    if (d.tab) tab = d.tab;
    else if (d.range !== undefined) range = Number(d.range);
    else if (d.month) month = month === d.month ? '' : d.month;
    else if (d.type) { filter.type = d.type; tab = 'holdings'; }
    else {
      if (d.move) { const i = layout.order.indexOf(d.move), j = i + Number(d.by); if (layout.order[j]) [layout.order[i], layout.order[j]] = [layout.order[j], layout.order[i]]; }
      else layout.hidden = layout.hidden.includes(d.hide) ? layout.hidden.filter(k => k !== d.hide) : [...layout.hidden, d.hide];
      store.set('layout', layout);
    }
    render();
  });
  app.addEventListener('input', e => {
    const k = e.target.dataset.f;
    if (!k) return;
    filter[k] = e.target.value; render();
    if (k === 'q') { const el = app.querySelector('[data-f=q]'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  });
  app.addEventListener('submit', async e => {
    if (e.target.id !== 'connect') return;
    e.preventDefault();
    const clientId = e.target.elements.clientId.value.trim(), raw = e.target.elements.sheet.value.trim();
    const sheetId = raw.match(/\/d\/([\w-]+)/)?.[1] || (/^[\w-]{20,}$/.test(raw) ? raw : '');
    if (!sheetId) return toast('Paste the full link of your Google Sheet.');
    store.set('clientId', clientId); store.set('sheetId', sheetId);
    working(Sheets.signedIn() ? 'Opening your sheet…' : 'Waiting for Google sign-in…', async () => {
      try { if (!Sheets.signedIn()) await Sheets.signIn(clientId); loading('Opening your sheet…'); await load(); }
      catch (x) { Sheets.signOut(); throw new Error(x.message); }
    });
  });
  document.addEventListener('pointermove', e => {
    const tip = $('#tip'), m = e.target.closest?.('[data-tip]');
    tip.hidden = !m || dlg.open;
    if (tip.hidden) return;
    tip.textContent = m.dataset.tip;
    tip.style.left = Math.max(8, Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8)) + 'px';
    tip.style.top = e.clientY + 14 + 'px';
  });

  render();
  if (Sheets.signedIn() && conf().sheetId) working('Opening your sheet…', load);
})();
