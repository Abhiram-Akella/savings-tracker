(function () {
  'use strict';
  const L = window.Logic, KEY = 'savings-tracker-v1';
  const $ = s => document.querySelector(s);
  const view = $('#view'), dlg = $('#dlg'), form = $('#form');
  const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  const money = v => inr.format(v);
  const short = v => v >= 1e7 ? `₹${+(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(2)} L` : money(v);
  const date = s => L.parse(s) ? L.parse(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  let tab = 'dashboard', editing = null, sample = false, filter = { type: '', owner: '' }, loadError = '';
  let data = { version: 1, holdings: [], history: [] };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) data = L.cleanData(JSON.parse(raw));
  } catch (e) { loadError = 'Saved data could not be read. It has not been overwritten.'; }

  function save() {
    if (sample) return;
    const on = L.today();
    data.history = data.history.filter(s => s.date !== on);
    data.history.push({ date: on, value: L.totals(data.holdings, on).value });
    if (loadError) return;
    try { localStorage.setItem(KEY, JSON.stringify(data)); }
    catch (e) { alert('Could not save in this browser. Download a backup now.'); }
  }

  const bars = (rows, total) => rows.length ? rows.map(r =>
    `<div class="bar" data-tip="${esc(r.label)}: ${money(r.value)} (${(r.value / (total || 1) * 100).toFixed(1)}%)">
      <span>${esc(r.label)}</span><span><i style="width:${r.value / (rows[0].value || 1) * 100}%"></i></span><span class="r">${short(r.value)}</span></div>`
  ).join('') : '<p class="muted">Nothing yet.</p>';

  function trend() {
    const h = data.history;
    if (h.length < 2) return '<p class="muted">The trend appears once you have updates on two different days.</p>';
    const W = Math.max(300, Math.min(innerWidth - 70, 1030)), H = 180, max = Math.max(...h.map(s => s.value)) || 1;
    const span = L.daysBetween(h[0].date, h[h.length - 1].date) || 1;
    const x = s => 8 + L.daysBetween(h[0].date, s.date) / span * (W - 16);
    const y = v => H - 24 - v / max * (H - 44);
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Total savings over time">
      <line x1="8" x2="${W - 8}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)"/>
      <polyline fill="none" stroke="var(--series)" stroke-width="2" points="${h.map(s => `${x(s)},${y(s.value)}`).join(' ')}"/>
      ${h.map(s => `<circle cx="${x(s)}" cy="${y(s.value)}" r="4" fill="var(--series)" data-tip="${date(s.date)}: ${money(s.value)}"/>`).join('')}
      <text x="8" y="12">${short(max)}</text><text x="8" y="${H - 6}">${date(h[0].date)}</text>
      <text x="${W - 8}" y="${H - 6}" text-anchor="end">${date(h[h.length - 1].date)}</text></svg>`;
  }

  const when = d => d < 0 ? `<span class="loss">⚠ ${-d} days ago</span>` : d === 0 ? '<span class="soon">⏰ Today</span>'
    : d <= 30 ? `<span class="soon">⏰ in ${d} days</span>` : `in ${d} days`;

  const eventTable = list => list.length ? `<div class="scroll"><table><tr><th>Date</th><th>What</th><th>When</th><th class="r">Amount</th></tr>
    ${list.map(e => `<tr><td>${date(e.date)}</td><td><a href="#" data-edit="${esc(e.holding.id)}">${esc(e.holding.name)}</a> <span class="muted">${e.kind === 'maturity' ? 'matures' : 'interest'}</span></td>
    <td>${when(e.days)}</td><td class="r">${money(e.amount)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Nothing due.</p>';

  function dashboard() {
    const list = data.holdings, t = L.totals(list);
    const next = L.events(list, L.today(), 90);
    const due = next.filter(e => e.days <= 30).reduce((a, e) => a + e.amount, 0);
    const old = L.stale(list);
    const tile = (label, value, sub) => `<div class="card tile"><small>${label}</small><b>${value}</b><small>${sub}</small></div>`;
    return `<div class="grid tiles">
      ${tile('Total savings', short(t.value), money(t.value))}
      ${tile('Gain on investments', `<span class="${t.gain < 0 ? 'loss' : 'gain'}">${t.gain < 0 ? '▼' : '▲'} ${short(Math.abs(t.gain))}</span>`, t.gainPct == null ? 'no investments yet' : `${t.gainPct.toFixed(1)}% on amount invested`)}
      ${tile('Coming in, next 30 days', short(due), 'maturities and interest')}
    </div>
    ${old.length ? `<div class="card soon">⚠ Not updated in over 30 days: ${old.map(h => `<a href="#" data-edit="${esc(h.id)}">${esc(h.name)}</a>`).join(', ')}</div>` : ''}
    <div class="card"><h2>Next 90 days</h2>${eventTable(next)}</div>
    <div class="grid">
      <div class="card"><h2>By type</h2>${bars(L.groupBy(list, 'type'), t.value)}</div>
      <div class="card"><h2>By bank / broker</h2>${bars(L.groupBy(list, 'institution'), t.value)}</div>
      <div class="card"><h2>By person</h2>${bars(L.groupBy(list, 'owner'), t.value)}</div>
    </div>
    <div class="card"><h2>Total over time</h2>${trend()}</div>`;
  }

  function holdings() {
    const owners = [...new Set(data.holdings.map(h => h.owner).filter(Boolean))].sort();
    const rows = data.holdings.filter(h => (!filter.type || h.type === filter.type) && (!filter.owner || h.owner === filter.owner))
      .sort((a, b) => a.closed - b.closed || L.currentValue(b) - L.currentValue(a));
    const opt = (v, label, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`;
    return `<div class="filters">
      <select data-filter="type" aria-label="Type">${opt('', 'All types', filter.type)}${Object.entries(L.TYPES).map(([k, v]) => opt(k, v, filter.type)).join('')}</select>
      <select data-filter="owner" aria-label="Person">${opt('', 'Everyone', filter.owner)}${owners.map(o => opt(o, o, filter.owner)).join('')}</select></div>
    <div class="card scroll"><table><tr><th>Name</th><th>Type</th><th>Where</th><th>Whose</th><th class="r">Invested</th><th class="r">Value now</th><th class="r">Rate</th><th>Matures</th></tr>
    ${rows.map(h => `<tr class="${h.closed ? 'muted' : ''}"><td><a href="#" data-edit="${esc(h.id)}">${esc(h.name)}</a>${h.closed ? ' (closed)' : ''}</td>
      <td>${L.TYPES[h.type]}</td><td>${esc(h.institution)}</td><td>${esc(h.owner)}</td><td class="r">${h.invested == null ? '—' : money(h.invested)}</td>
      <td class="r">${money(L.currentValue(h))}</td><td class="r">${h.rate == null ? '—' : h.rate + '%'}</td><td>${date(h.maturityDate)}</td></tr>`).join('')
      || '<tr><td colspan="8" class="muted">No entries.</td></tr>'}</table></div>`;
  }

  const upcoming = () => `<div class="card"><h2>Maturities and interest, next 12 months</h2>
    <p class="muted">A web page cannot remind you while it is closed. Add these dates to your phone calendar: you get an alert 7 days before a maturity and 1 day before interest.</p>
    <p><button data-act="ics">Download calendar reminders (.ics)</button></p>${eventTable(L.events(data.holdings))}</div>`;

  const backup = () => `<div class="card"><h2>Backup and move</h2>
    <p>Your data stays in this browser on this device. It is not uploaded and does not sync. Clearing browser data erases it, so download a backup after you make changes.</p>
    <p class="muted">Backup files are not encrypted. Keep them somewhere private and never put them in the GitHub repository.</p>
    <div class="filters"><button data-act="json">Download backup</button><button data-act="csv">Export for Excel (.csv)</button>
    <label class="check">Restore from backup <input type="file" id="file" accept=".json,application/json"></label></div></div>`;

  function render() {
    const empty = !data.holdings.length && tab !== 'data';
    const banner = loadError ? `<div class="card error">${loadError}</div>`
      : sample ? '<div class="card soon">Sample data. Nothing here is saved. <button data-act="exit">Exit sample</button></div>' : '';
    view.innerHTML = banner + (empty
      ? '<div class="card"><h2>Start with your first saving</h2><p>Add a bank account, deposit, bond, fund or anything else.</p><button class="primary" data-act="add">+ Add saving</button> <button data-act="sample">Try with sample data</button></div>'
      : { dashboard, holdings, upcoming, data: backup }[tab]());
    document.querySelectorAll('[data-tab]').forEach(b => b.toggleAttribute('aria-current', b.dataset.tab === tab));
    $('#tip').hidden = true;
  }

  function sampleData() {
    const on = L.today(), m = n => L.addMonths(on, n);
    const h = (id, name, type, institution, owner, invested, extra) => ({ id, name, type, institution, owner, invested, updatedOn: on, ...extra });
    return L.cleanData({ holdings: [
      h('s1', 'Salary account', 'account', 'Example Bank', 'Self', 185000),
      h('s2', '1-year deposit', 'fd', 'Example Bank', 'Parent', 500000, { rate: 7.1, startDate: m(-11), maturityDate: new Date(Date.parse(on) + 20 * 864e5).toISOString().slice(0, 10) }),
      h('s3', 'Infrastructure bond', 'bond', 'Sample Issuer', 'Self', 200000, { rate: 8.2, payout: 'quarterly', startDate: m(-20), maturityDate: m(16) }),
      h('s4', 'Index fund', 'mf', 'Demo Broker', 'Self', 300000, { currentValue: 358000 }),
      h('s5', 'Shares', 'stock', 'Demo Broker', 'Parent', 150000, { currentValue: 141500 })
    ], history: [5, 4, 3, 2, 1, 0].map((n, i) => ({ date: m(-n), value: [1270000, 1305000, 1330000, 1362000, 1388000, 1412000][i] })) });
  }

  function syncFields() {
    const type = form.elements.type.value;
    form.querySelectorAll('[data-for]').forEach(el => { el.hidden = !el.dataset.for.split(' ').includes(type); });
    $('#investedLabel').textContent = type === 'account' || type === 'cash' ? 'Balance (₹)' : 'Amount invested (₹)';
  }

  function open(id) {
    editing = data.holdings.find(h => h.id === id) || null;
    form.reset();
    $('#formError').textContent = '';
    $('#dlgTitle').textContent = editing ? 'Edit saving' : 'Add saving';
    $('#del').hidden = !editing;
    if (editing) for (const el of form.elements) {
      if (!el.name) continue;
      if (el.type === 'checkbox') el.checked = editing[el.name]; else el.value = editing[el.name] ?? '';
    }
    for (const [list, key] of [['#institutions', 'institution'], ['#owners', 'owner']])
      $(list).innerHTML = [...new Set(data.holdings.map(h => h[key]).filter(Boolean))].map(v => `<option value="${esc(v)}">`).join('');
    syncFields();
    dlg.showModal();
  }

  form.addEventListener('submit', e => {
    e.preventDefault();
    const h = Object.fromEntries(new FormData(form));
    /* Fields hidden for this type must not keep old values. */
    form.querySelectorAll('[data-for][hidden] [name]').forEach(el => { h[el.name] = ''; });
    if (h.startDate && h.maturityDate && h.maturityDate <= h.startDate) {
      $('#formError').textContent = 'Maturity date must be after the start date.'; return;
    }
    if (!h.name.trim()) { $('#formError').textContent = 'Enter a name.'; return; }
    Object.assign(h, { id: editing ? editing.id : `h-${Date.now()}`, closed: form.elements.closed.checked, updatedOn: L.today() });
    const clean = L.cleanData({ holdings: [h] }).holdings[0];
    const i = data.holdings.findIndex(x => x.id === clean.id);
    if (i < 0) data.holdings.push(clean); else data.holdings[i] = clean;
    save(); dlg.close(); render();
  });
  form.elements.type.innerHTML = Object.entries(L.TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  form.elements.type.addEventListener('change', syncFields);
  $('#cancel').onclick = () => dlg.close();
  $('#del').onclick = () => {
    if (!confirm(`Delete "${editing.name}"?`)) return;
    data.holdings = data.holdings.filter(h => h !== editing);
    save(); dlg.close(); render();
  };
  $('#add').onclick = () => open();

  function download(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  let real = null;
  const actions = {
    add: () => open(),
    sample: () => { real = data; data = sampleData(); sample = true; render(); },
    exit: () => { data = real; sample = false; render(); },
    ics: () => download('savings-reminders.ics', L.toICS(L.events(data.holdings, L.today(), 3650).filter(e => e.days >= 0)), 'text/calendar'),
    csv: () => download('savings.csv', '\ufeff' + L.toCSV(data.holdings), 'text/csv'),
    json: () => download(`savings-backup-${L.today()}.json`, JSON.stringify(data, null, 2), 'application/json')
  };

  document.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-edit],[data-act]');
    if (!t) return;
    e.preventDefault();
    if (t.dataset.tab) { tab = t.dataset.tab; render(); }
    else if (t.dataset.edit) open(t.dataset.edit);
    else actions[t.dataset.act]();
  });
  view.addEventListener('change', async e => {
    if (e.target.dataset.filter) { filter[e.target.dataset.filter] = e.target.value; render(); return; }
    if (e.target.id !== 'file' || !e.target.files[0]) return;
    try {
      const next = L.cleanData(JSON.parse(await e.target.files[0].text()));
      if (!confirm(`Replace everything here with ${next.holdings.length} entries from this backup?`)) return;
      data = next; sample = false; loadError = ''; save(); tab = 'dashboard'; render();
    } catch (err) { alert(`Could not restore: ${err.message}`); }
  });
  document.addEventListener('pointermove', e => {
    const tip = $('#tip'), m = e.target.closest && e.target.closest('[data-tip]');
    tip.hidden = !m;
    if (!m) return;
    tip.textContent = m.dataset.tip;
    tip.style.left = Math.min(e.clientX + 12, innerWidth - tip.offsetWidth - 8) + 'px';
    tip.style.top = e.clientY + 14 + 'px';
  });
  render();
})();
