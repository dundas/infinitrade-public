# Selling puts vs buying the stock every month (dataset, December 2026)

Derived results behind the article "Getting paid to wait". Replay version: commit 05847567 of Infinitrade's research repository (private for now), scripts/options-sprint/backtest/: put-entry-run.ts and put-entry-run-spy.ts choose each put from the quotes (expiration, strike, the 15:45 bid; for the ten stocks, the earnings skip). SPY's script can also price 2013 to 2022 from modelled marks; those rows are not in this dataset, which uses quoted bids only; put-entry-lib.ts runs the accounts; put-entry-profile.ts and put-entry-dataset.ts build these files.

## The question
If you sell puts on a stock you want to own, do you end up better or worse off than if you simply bought the stock with the same money every month?

## The plan tested
On each option cycle entry day (roughly monthly), new money arrives: cash for one put (strike x 100) plus stock worth 10% of that cash, bought at once. The put is the listed expiration closest to 30 days out (21 to 40 days) at the strike closest to an absolute delta of 0.20. The account sells as many whole puts as its uncommitted cash covers, so cash left from earlier premiums and expired puts can back more than one contract. Of each net premium, 20% buys shares and 80% stays as cash. If the stock closes below the strike at expiration, the put is assigned and the shares are kept. For the ten stocks, an expiration 0 to 3 trading days after an earnings report is skipped (SPY has no earnings reports, so no skip). Puts are sold at the bid at 15:45 New York time, and $0.0065 a share is charged on the sale and on assignment. Cash earns the 13-week Treasury bill rate.

The comparison, "buy monthly", puts exactly the same money into the stock on the same days, with dividends reinvested.

The entry share price is estimated from the strike plus the call midpoint minus the put midpoint at that strike. A run must start on a priced cycle. If a later cycle has no usable price estimate, both accounts still receive a deposit sized using the last available strike. They use the stock close for share purchases that day and the plan sells no new puts. Open puts at the horizon are deducted at the last available mark.

## Sample
SPY and the ten largest S&P 500 companies on 4 March 2022 (AAPL, MSFT, GOOGL, AMZN, TSLA, BRK.B, NVDA, META, UNH, JNJ). Entry days from March 2022; every 12-month window ends on or before 18 December 2026. 512 windows in all.

## December correction
The original export included 24 runs that stopped before the 12-month horizon, 12 each for JNJ and UNH. The corrected export retains the 512 complete rows unchanged, including 46 for SPY. For a weekend anniversary we use the preceding trading day. We calculated the summaries at full precision before rounding to six decimals. Recomputing from the rounded starts.csv may change the last decimal.

## Coverage check
Across the overlapping runs, 496 of 6,785 deposit dates had no usable option-implied share price. This affected 224 runs. As a sensitivity check, we removed those runs and recalculated all eight medians on the remaining 288. Each median stayed on the same side of zero. Excluding incomplete pricing can change the mix of stocks and dates, so this check does not eliminate potential bias.

## Files
- **starts.csv**: one row per 12-month window. stock_move_12m is the stock's closing price at the end divided by its option-implied 15:45 price at the start, minus 1; max_rise / max_drop are the highest and lowest closes in the window on the same basis. plan_vs_buy_monthly is the plan's account value divided by the buy-monthly account value on the end date, minus 1 (0.05 = 5% more). contributions is the number of monthly deposits in the window, paid in whether or not a put could be sold that month; puts_sold and puts_assigned count contracts. Money-weighted return is the annual rate that turns the dated contributions into the end value. Fractions, not percentages.
- **stocks.csv**: per ticker. Price growth per year and volatility are measured on daily closes, 7 March 2022 to 30 November 2026.
- **buckets.csv**: the windows grouped by the stock's own 12-month move.

## What it cannot tell you
- Windows overlap, and there is one market path per stock, so the rows are not independent observations.
- Ten large US stocks and SPY over 2022 to 2026 are not all stocks or all markets. A newly listed stock cannot be tested this way.
- This plan and this breakdown were chosen after earlier results had been seen. They describe what happened; they are not a pre-registered test. A separate pre-registered test on SPY alone came out inconclusive (57 months of quotes, fewer than the 120 required).
- The first version of the exit rule dropped puts that expired worthless; it was fixed (the exit falls back to the last ask of the day, then to intrinsic value) and everything was rerun.
- Nothing here is a forecast or personal advice.

## Not included
Option quotes, strikes, premiums and share prices are vendor data (Massive NBBO quotes; Yahoo prices) and are not redistributed. The code is in Infinitrade's research repository, which is not public yet; with access to those sources and that code, every row can be rebuilt.

The original selection code reproduced the archived option cycles from cached Massive responses. A separate Python implementation checked the account calculations, daily price paths, money-weighted returns and summaries against the export. This verifies the calculations conditional on the selected contracts and source data.
