# Savings Tracker

A Google Apps Script web app on top of a private Google Sheet.

## Set up (once)
1. Open the tracker Google Sheet. Its first tab holds one saving per row; keep the header row.
2. Extensions > Apps Script. In Project Settings, turn on "Show appsscript.json".
3. Copy the files from `apps-script/` in: `Code.js` to `Code.gs`, `Logic.js` to `Logic.gs`, `Index.html`, `appsscript.json`.
4. Choose the `setup` function, Run, and approve access.
5. Deploy > New deployment > Web app. Execute as **Me**, access **Only myself**.

After changing code: Deploy > Manage deployments > edit > New version.

## Prices
- Mutual funds: AMFI daily NAV. Needs `amfiCode` (AMFI scheme code or ISIN) and `units`.
- Stocks: Google Finance. Needs `ticker` (such as `NSE:INFY`) and `units`.
- Without those, the typed current value is used.
- Refreshed daily around 10 pm IST, or with "Update prices".

## Estimates
RD and cumulative deposit values are estimates. Interest is before tax.

## Rule
Real figures stay in Drive. Never commit them here.

## Tests
`node --test`
