# Savings Tracker

A website (`docs/`, served by GitHub Pages) over a private Google Sheet. Apps Script refreshes prices and records history each night.

## Website set up (once)
1. GitHub repo > Settings > Pages: Deploy from a branch, `main`, folder `/docs`. (Free accounts need a public repo.)
2. [Google Cloud console](https://console.cloud.google.com): create a project, then enable **Google Sheets API**.
3. Google Auth Platform: set the app name and your email, audience **External**, and add your own Google account under **Test users**.
4. Clients > Create client > **Web application**. Under Authorized JavaScript origins add `https://abhiram-akella.github.io` (no path, no trailing slash). Copy the client ID.
5. Open https://abhiram-akella.github.io/savings-tracker/ , paste the client ID and your sheet link, and sign in.

Optionally put the client ID in `docs/config.js`. It is not a secret. Never put figures in this repo.
`docs/logic.js` must stay identical to `apps-script/Logic.js` (a test checks this).

## Apps Script set up (once, for nightly prices)
1. Open the tracker Google Sheet. Its first tab holds one saving per row; keep the header row.
2. Extensions > Apps Script. In Project Settings, turn on "Show appsscript.json".
3. Copy the files from `apps-script/` in: `Code.js` to `Code.gs`, `Logic.js` to `Logic.gs`, `Index.html`, `appsscript.json`.
4. Choose the `setup` function, Run, and approve access.
5. Optional: Deploy > New deployment > Web app (Execute as **Me**, access **Only myself**) for the basic built-in screen.

After changing code: Deploy > Manage deployments > edit > New version.

## Prices
- Mutual funds: AMFI daily NAV. Needs `amfiCode` (AMFI scheme code or ISIN) and `units`.
- Stocks: Google Finance. Needs `ticker` (such as `NSE:INFY`) and `units`.
- Without those, the typed current value is used.
- Refreshed daily around 10 pm IST, or with "Update prices".

## Monthly instalments
- Recurring deposits add each instalment on their own.
- Mutual fund SIPs: set the monthly amount and day. The nightly job adds the amount, and units at the NAV it then has. Correct them against your statement now and then; skipped or failed payments are not detected.

## Past gains
"Sold or matured" on a holding records the date and amount received; a part sale of a stock or fund splits the entry. The Past gains tab totals them by financial year and kind, before tax.

## Estimates
RD and cumulative deposit values are estimates. Interest is before tax.

## Rule
Real figures stay in Drive. Never commit them here.

## Tests
`node --test`
