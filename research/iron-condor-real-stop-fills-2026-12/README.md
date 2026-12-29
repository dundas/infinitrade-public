# Iron condor stops: backtest against real quotes (method, code and results, December 2026)

Rules, code and derived results behind the article "My AI agent's backtest said +$13,806. Real quotes said −$13,826." [LINK: article, once live]. Copied from commit cb6e0d696 of Infinitrade's research repository (private), with the redactions marked below.

## The question
Does an SPX iron condor that made money in a backtest still make money when its stop-losses fill at prices the market actually quoted? This one did not. The same 183 trades, from 9 March 2022 to 17 December 2026, made a profit of $13,806 in the backtest and a loss of $13,826 on real option quotes. This is one structure on one index in one period, so it does not show whether iron condors in general make or lose money.

## The trade tested
A 2-day iron condor on SPX, the S&P 500 index: on Wednesday afternoon, sell a put below the index and a call above it, around 8 delta, and buy a put and a call further out to cap the loss. The money collected up front is the credit. Anything still open is closed on Thursday afternoon. The stop-loss triggers when buying the condor back costs 1.25 times the credit. An AI agent proposed this version in a weekly search over settings; it was never traded. The wing width and the VIX filter are withheld, so these files alone do not reproduce the trade list.

The same test was run on the settings in use for this strategy, which are withheld entirely.

## Two ways of handling the stop
- **Backtest** (`code/simulate.ts`, lines 148 to 160): the options expire on Friday, but the backtest closes every trade on Thursday, pricing it at Thursday's close with one day left. It checks the stop only then. If the stop has been hit, it books the exit at exactly the stop level, a loss of a quarter of the credit at 1.25 times, and charges no fees. An AI wrote this code.
- **Real quotes** (`code/ic-fill-lib.ts`): the stop triggers in the first minute that the condor's mid price (halfway between bid and ask) reaches 1.25 times the entry credit, and fills at that minute's natural price: sell at the bid, buy at the ask. Entry is at the natural credit on Wednesday at 15:45 New York time. Fees are $12 per condor.

The full rules, written down before any quote was fetched, are in `pre-registration.md`.

## Results

| Same 183 trades, one condor each | Backtest | Real quotes |
|---|---:|---:|
| Total | Profit of $13,806 | Loss of $13,826 |
| Average per trade | Profit of $75 | Loss of $75.55 |
| Median trade | Profit of $81 | Loss of $132 |
| Trades stopped | 69 of 183 (38%) | 112 of 183 (61%) |

The median is the middle trade when all are ranked. The 95% bootstrap confidence interval for the real average runs from a loss of $144 to a loss of $12. The pre-registered verdict was FAIL, for this version and for the settings in use (an average loss of $113.51 over 149 trades).

## Files
- **trades.csv**: one row per priced trade. Dollars are per condor (one lot).
  - `config`: `candidate` (the AI agent's version, 1.25 times stop) or `in_use` (the settings in use, withheld).
  - `trade`: order of entry within the config. `year`: the year of entry. Exact dates are left out because they could reveal the withheld VIX filter.
  - `backtest_stopped`, `backtest_pnl`: what the backtest did with the trade.
  - `real_stopped`, `real_pnl`: the pre-registered real-quote rule.
  - `real_exit_day`, `real_exit_time`: when the real-quote exit happened, as the weekday and the minute in New York time (no date). A stopped trade exits at its trigger minute; every other trade exits on Thursday at 15:45. Entry is always Wednesday at 15:45.
  - `stop_fill_multiple`: for stopped candidate trades, the cost to close divided by the entry credit. Left blank for `in_use`, where it would reveal the stop level.
  - `real_pnl_mid`: the same trades, entered and closed at mid prices.
  - `stop_2x_pnl`: candidate only; the same trades with the stop at 2 times the credit. This comparison was chosen after the result was seen, so it describes these trades and is not a second test.
- **pre-registration.md**: the rules, redacted where marked.
- **code/ic-fill-lib.ts**, **code/ic-fill-lib.test.ts**: the real-quote stop trigger and fill, and its tests (run with `bun test`). The tests use made-up prices.
- **code/simulate.ts**: the backtest, unchanged.

The runner that fetches quotes and applies these rules to each trade is not included: it holds the withheld settings, and it needs option quotes from Massive, which are not redistributed. For each trade it takes the backtest's strikes, prices entry at Wednesday 15:45, samples the condor every 5 minutes from Wednesday 15:50 to 16:00 and from Thursday 09:31 to 15:45, re-checks the 5 minutes before any trigger minute by minute, and passes those samples to `resolve` in `code/ic-fill-lib.ts`. The exit day and time of every trade are in `trades.csv`, so the schedule can be checked against the results.

## What it cannot tell you
- What live orders would have got. It tests one condor at a time on historical quotes and does not model size or queue.
- Whether iron condors in general lose money. One structure, one index, 2022 to 2026.
- Which stop level is best. The 2 times comparison was chosen after the result.
- 31 of 214 candidate trades (14%) could not be priced, mostly because of market holidays or a far strike that was not listed, and are not in the file. Crediting each with its backtest profit still leaves a loss of about $9,971.

My other studies in December 2026 found no strategy that survived testing either.

## Not included
Option quotes, strikes, credits and exit prices; the withheld settings; the runner; any account or position.

This is a test on past prices. It is not a forecast, a recommendation or personal financial advice.
