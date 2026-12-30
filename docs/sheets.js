/* Google sign-in and Sheets API. All writes use RAW so typed text never runs as a formula. */
window.Sheets = (function () {
  'use strict';
  const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
  const COLS = ['id', 'type', 'name', 'startDate', 'maturityDate', 'payDay', 'monthly', 'invested', 'rate', 'maturityAmount', 'payout', 'currentValue', 'amfiCode', 'ticker', 'units', 'price', 'priceDate', 'closed', 'notes', 'institution', 'sipLast', 'closedOn', 'received', 'fromIpo'];
  const DATES = ['startDate', 'maturityDate', 'priceDate', 'sipLast', 'closedOn'];
  const NUMBERS = ['payDay', 'monthly', 'invested', 'rate', 'maturityAmount', 'currentValue', 'units', 'price', 'received'];
  let token = null, sheetId = '';
  try { const t = JSON.parse(sessionStorage.getItem('st-token')); if (t && t.until > Date.now()) token = t; } catch (e) { /* no saved session */ }

  const serial = v => typeof v === 'number' ? new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10) : String(v ?? '');

  function signIn(clientId) {
    return new Promise((resolve, reject) => {
      if (!window.google?.accounts) return reject(new Error('Google sign-in did not load. Check your connection or ad blocker.'));
      google.accounts.oauth2.initTokenClient({
        client_id: clientId, scope: SCOPE,
        callback: r => {
          if (r.error) return reject(new Error(r.error_description || r.error));
          token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
          sessionStorage.setItem('st-token', JSON.stringify(token));
          resolve();
        },
        error_callback: e => reject(new Error(e.message || 'Sign-in was closed.'))
      }).requestAccessToken();
    });
  }
  function signOut() { token = null; sessionStorage.removeItem('st-token'); }
  const signedIn = () => !!token && token.until > Date.now();

  async function api(path, method, body) {
    if (!signedIn()) { const e = new Error('Your session ended. Sign in again.'); e.auth = true; throw e; }
    const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + path, {
      method: method || 'GET',
      headers: { Authorization: 'Bearer ' + token.value, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(json.error?.message || 'Google Sheets error ' + res.status);
      if (res.status === 401) { signOut(); e.auth = true; }
      throw e;
    }
    return json;
  }
  const quote = t => encodeURIComponent("'" + t.replace(/'/g, "''") + "'");
  const values = async (tab, range) => (await api(`/values/${quote(tab)}${range ? '!' + range : ''}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER`)).values || [];
  const put = (tab, a1, rows) => api(`/values/${quote(tab)}!${a1}?valueInputOption=RAW`, 'PUT', { values: rows });
  const tabs = async () => (await api('?fields=sheets.properties(sheetId,title,index,gridProperties(columnCount,rowCount))')).sheets.map(s => s.properties).sort((a, b) => a.index - b.index);
  const column = i => String.fromCharCode(65 + i);

  /* Reads the first tab and finds columns by header name. */
  async function table() {
    const all = await tabs(), first = all[0];
    const rows = await values(first.title);
    const head = (rows[0] || []).map(String);
    if (!head.includes('id') || !head.includes('name') || !head.includes('type')) throw new Error('The first tab is not a Savings Tracker sheet: its first row needs id, type, name.');
    const missing = COLS.filter(c => !head.includes(c));
    if (missing.length) {
      const extra = head.length + missing.length - (first.gridProperties?.columnCount || 26);
      if (extra > 0) await api(':batchUpdate', 'POST', { requests: [{ appendDimension: { sheetId: first.sheetId, dimension: 'COLUMNS', length: extra } }] });
      await put(first.title, column(head.length) + '1', [missing]);
      head.push(...missing);
    }
    const list = [];
    rows.slice(1).forEach((row, i) => {
      const h = { row: i + 2, raw: row };
      head.forEach((c, j) => { h[c] = row[j] ?? ''; });
      DATES.forEach(c => { h[c] = serial(h[c]); });
      NUMBERS.forEach(c => { h[c] = h[c] === '' || !isFinite(h[c]) ? '' : Number(h[c]); });
      ['id', 'type', 'name', 'payout', 'amfiCode', 'ticker', 'notes', 'institution'].forEach(c => { h[c] = String(h[c]); });
      h.closed = String(h.closed).toLowerCase() === 'true';
      h.fromIpo = String(h.fromIpo).toLowerCase() === 'true';
      if (h.name) list.push(h);
    });
    return { tab: first, head, list, all, used: rows.length };
  }

  async function load(id) {
    sheetId = id;
    const t = await table();
    for (const h of t.list) if (!h.id) { h.id = crypto.randomUUID(); await put(t.tab.title, column(t.head.indexOf('id')) + h.row, [[h.id]]); }
    const has = name => t.all.some(s => s.title === name);
    const history = has('History') ? (await values('History')).map(r => ({ date: serial(r[0]), value: Number(r[1]) })).filter(p => p.date && isFinite(p.value)) : [];
    const settings = {};
    if (has('Settings')) (await values('Settings')).forEach(r => { settings[r[0]] = r[1]; });
    return { holdings: t.list, history, settings };
  }

  /* The sheet is re-read first, so a row moved by another edit is still found by its id. */
  async function save(h) {
    const t = await table();
    const old = h.id ? t.list.find(x => x.id === h.id) : null;
    if (h.id && !old) throw new Error('That entry is no longer in the sheet. Reload the page.');
    const next = { ...old, ...h, id: h.id || crypto.randomUUID() };
    if (old && (old.amfiCode !== next.amfiCode || old.ticker !== next.ticker)) { next.price = ''; next.priceDate = ''; }
    /* Columns you added yourself keep their values. */
    const row = t.head.map((c, j) => COLS.includes(c) ? next[c] ?? '' : old?.raw[j] ?? null);
    if (old) await put(t.tab.title, 'A' + old.row, [row]);
    else await api(`/values/${quote(t.tab.title)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, 'POST', { values: [row] });
  }

  /* Both halves of a part sale are written in one request, so neither can be saved alone. */
  async function split(rest, sold) {
    const t = await table(), old = t.list.find(x => x.id === rest.id);
    if (!old) throw new Error('That entry is no longer in the sheet. Reload the page.');
    const cells = next => t.head.map((c, j) => COLS.includes(c) ? next[c] ?? '' : old.raw[j] ?? null);
    const at = t.used + 1, short = at - (t.tab.gridProperties?.rowCount || 1000);
    if (short > 0) await api(':batchUpdate', 'POST', { requests: [{ appendDimension: { sheetId: t.tab.sheetId, dimension: 'ROWS', length: short } }] });
    const range = row => `'${t.tab.title.replace(/'/g, "''")}'!A${row}`;
    await api('/values:batchUpdate', 'POST', { valueInputOption: 'RAW', data: [
      { range: range(old.row), values: [cells({ ...old, ...rest })] },
      { range: range(at), values: [cells({ ...old, ...sold, id: crypto.randomUUID() })] }
    ] });
  }

  async function remove(id) {
    const t = await table(), old = t.list.find(x => x.id === id);
    if (old) await api(':batchUpdate', 'POST', { requests: [{ deleteDimension: { range: { sheetId: t.tab.sheetId, dimension: 'ROWS', startIndex: old.row - 1, endIndex: old.row } } }] });
  }

  async function setSetting(key, value) {
    if (!(await tabs()).some(s => s.title === 'Settings')) await api(':batchUpdate', 'POST', { requests: [{ addSheet: { properties: { title: 'Settings' } } }] });
    const rows = await values('Settings');
    const i = rows.findIndex(r => r[0] === key);
    await put('Settings', 'A' + (i < 0 ? rows.length + 1 : i + 1), [[key, value]]);
  }

  return { COLS, signIn, signOut, signedIn, load, save, split, remove, setSetting };
})();
