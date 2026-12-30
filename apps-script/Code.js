var COLS = ['id', 'type', 'name', 'startDate', 'maturityDate', 'payDay', 'monthly', 'invested', 'rate', 'maturityAmount', 'payout', 'currentValue', 'amfiCode', 'ticker', 'units', 'price', 'priceDate', 'closed', 'notes', 'institution', 'sipLast', 'closedOn', 'received', 'fromIpo'];
var TEXT = ['id', 'type', 'name', 'startDate', 'maturityDate', 'payout', 'amfiCode', 'ticker', 'priceDate', 'notes', 'institution', 'sipLast', 'closedOn'];

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index').setTitle('Savings Tracker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/* Run once from the editor. */
function setup() {
  ensureColumns_();
  var sheet = holdingsSheet_();
  var head = sheet.getRange(1, 1, 1, COLS.length).getValues()[0];
  if (head.join() !== COLS.join()) throw new Error('The first row of the first tab must be: ' + COLS.join(','));
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyRefresh').timeBased().everyDays(1).atHour(22).inTimezone('Asia/Kolkata').create();
  dailyRefresh();
}

function today_() { return Utilities.formatDate(new Date(), 'Asia/Kolkata', 'yyyy-MM-dd'); }
function book_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function holdingsSheet_() { return book_().getSheets()[0]; }
function tab_(name) { return book_().getSheetByName(name) || book_().insertSheet(name, book_().getSheets().length); }

/* Adds headers for columns introduced after the sheet was made. */
function ensureColumns_() {
  var sheet = holdingsSheet_();
  if (sheet.getMaxColumns() < COLS.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), COLS.length - sheet.getMaxColumns());
  var head = sheet.getRange(1, 1, 1, COLS.length).getValues()[0];
  COLS.forEach(function (c, j) {
    if (head[j] === '') sheet.getRange(1, j + 1).setValue(c);
    else if (head[j] !== c) throw new Error('Column ' + (j + 1) + ' of the first tab should be ' + c + ', not ' + head[j]);
  });
}

function applySips_(on) {
  read_().forEach(function (h) {
    for (var i = 0; i < 24; i++) {
      var change = Logic.sip(h, on);
      if (!change) break;
      Object.keys(change).forEach(function (k) {
        h[k] = change[k];
        holdingsSheet_().getRange(h.row, COLS.indexOf(k) + 1).setValue(change[k]);
      });
    }
  });
}

function read_() {
  var rows = holdingsSheet_().getDataRange().getValues();
  return rows.slice(1).map(function (row, i) {
    var h = { row: i + 2 };
    COLS.forEach(function (c, j) {
      var v = row[j];
      /* Sheets turns typed dates into Date objects. */
      if (v instanceof Date) v = Utilities.formatDate(v, book_().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
      h[c] = TEXT.indexOf(c) >= 0 ? String(v) : v;
    });
    h.closed = String(h.closed).toLowerCase() === 'true';
    if (!h.id && h.name) { h.id = Utilities.getUuid(); holdingsSheet_().getRange(h.row, 1).setValue(h.id); }
    return h;
  }).filter(function (h) { return h.name; });
}

function getData() {
  var on = today_(), list = read_();
  var hist = book_().getSheetByName('History');
  return {
    types: Logic.TYPES,
    holdings: list.map(function (h) {
      return Object.assign({}, h, { valueNow: Logic.value(h, on), investedNow: Logic.invested(h, on) });
    }),
    summary: Logic.summary(list, on),
    events: Logic.events(list, on, 365),
    history: hist && hist.getLastRow() ? hist.getDataRange().getValues().map(function (r) {
      return { date: r[0] instanceof Date ? Utilities.formatDate(r[0], book_().getSpreadsheetTimeZone(), 'yyyy-MM-dd') : String(r[0]), value: Number(r[1]) };
    }) : []
  };
}

/* Stops text typed in the website from being run as a sheet formula. */
function safe_(v) { return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v : v; }

function saveHolding(input) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    if (!input || !String(input.name || '').trim()) throw new Error('Enter a name.');
    if (!Logic.TYPES.hasOwnProperty(input.type)) throw new Error('Unknown type.');
    if (input.startDate && input.maturityDate && input.maturityDate <= input.startDate) throw new Error('Maturity date must be after the start date.');
    var old = read_().filter(function (h) { return h.id === input.id; })[0];
    if (input.id && !old) throw new Error('That entry was removed from the sheet. Reload the page.');
    var h = Object.assign({}, old || {}, input, { id: old ? old.id : Utilities.getUuid() });
    if (old && (old.amfiCode !== String(h.amfiCode) || old.ticker !== String(h.ticker))) { h.price = ''; h.priceDate = ''; }
    var row = COLS.map(function (c) { return safe_(h[c] === undefined || h[c] === null ? '' : h[c]); });
    var sheet = holdingsSheet_(), n = old ? old.row : sheet.getLastRow() + 1;
    sheet.getRange(n, 1, 1, COLS.length).setValues([row]);
  } finally { lock.releaseLock(); }
  return getData();
}

function deleteHolding(id) {
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try {
    var h = read_().filter(function (x) { return x.id === id; })[0];
    if (h) holdingsSheet_().deleteRow(h.row);
  } finally { lock.releaseLock(); }
  return getData();
}

function setCells_(h, price, date) {
  holdingsSheet_().getRange(h.row, COLS.indexOf('price') + 1, 1, 2).setValues([[price, date]]);
}

function refreshFunds_(list) {
  var funds = list.filter(function (h) { return h.type === 'mf' && h.amfiCode && !h.closed; });
  if (!funds.length) return;
  var text = UrlFetchApp.fetch('https://portal.amfiindia.com/spages/NAVAll.txt').getContentText();
  var navs = Logic.parseNav(text, funds.map(function (h) { return h.amfiCode; }));
  funds.forEach(function (h) { var n = navs[h.amfiCode]; if (n) setCells_(h, n.price, n.date); });
}

/* GOOGLEFINANCE only works as a sheet formula, so use a scratch tab. Run after market close. */
function refreshStocks_(list) {
  var stocks = list.filter(function (h) { return h.type === 'stock' && /^(NSE|BOM):[A-Z0-9&\-]+$/.test(h.ticker) && !h.closed; });
  if (!stocks.length) return;
  var scratch = tab_('Prices');
  scratch.clear();
  var range = scratch.getRange(1, 1, stocks.length, 1);
  range.setFormulas(stocks.map(function (h) { return ['=IFERROR(GOOGLEFINANCE("' + h.ticker + '","price"),"")']; }));
  SpreadsheetApp.flush();
  Utilities.sleep(5000);
  range.getValues().forEach(function (r, i) { if (r[0] > 0) setCells_(stocks[i], r[0], today_()); });
}

function dailyRefresh() {
  ensureColumns_();
  var list = read_(), errors = [];
  [refreshFunds_, refreshStocks_].forEach(function (f) {
    try { f(list); } catch (e) { errors.push(e.message); }
  });
  var on = today_();
  var lock = LockService.getDocumentLock();
  lock.waitLock(20000);
  try { applySips_(on); } finally { lock.releaseLock(); }
  var sheet = tab_('History'), last = sheet.getLastRow();
  var lastDate = last ? sheet.getRange(last, 1).getDisplayValue() : '';
  sheet.getRange(lastDate === on ? last : last + 1, 1, 1, 2).setNumberFormats([['@', '0']]).setValues([[on, Logic.summary(read_(), on).total]]);
  if (errors.length) throw new Error('Price refresh failed: ' + errors.join('; '));
}

function refreshNow() { dailyRefresh(); return getData(); }
