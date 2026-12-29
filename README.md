# Savings Tracker

One place for bank balances, deposits, bonds, stocks, mutual funds and other savings.

## Run it
Download the repository and open `index.html` in a browser. No install, build step or server.

## What it does
- **Dashboard:** total savings, gain, money coming in, split by type / institution / person, trend over time
- **Holdings:** add, edit, close and filter entries
- **Upcoming:** maturities and interest dates for 12 months, with calendar reminders (`.ics`)
- **Backup:** download and restore JSON, export CSV

## Your data
Data is stored only in the browser you use (localStorage). It does not sync between devices.
Move it with Backup > Download, then Restore on the other device.
Never commit backup files to this repository.

## How values are worked out
- Stocks, funds, gold and balances are entered by hand; there is no live price feed.
- A fixed deposit paying at maturity is estimated with quarterly compounding, unless you enter the value.
- Interest dates are counted back from the maturity date; amounts are before tax.

## Tests
`node --test`
