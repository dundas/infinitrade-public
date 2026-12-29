> **Public copy, redacted 29 December 2026.** Copied from the private repository at commit cb6e0d696. Changed only where marked [withheld]: the candidate's wing width and VIX filter, and every setting of the configuration in use (BASE), because they are live strategy settings. Nothing else was edited; the erratum at the end was in the original.

# Pre-registration: do the autoresearch iron condor's stops survive real SPXW quotes?

Written 2026-12-28, before any quote below was fetched or looked at. Do not change these rules after results exist; if a rule must change, add a dated amendment and report both versions.

## Why

The weekly autoresearch report (2026-12-27) scores SPX iron condors with a Black-Scholes simulator (`scripts/autoresearch/simulate.ts`). Its profit rests on two assumptions it never checks:

1. **Credit.** Each trade collects 70% of the Black-Scholes value (`bsCreditScale` 0.70).
2. **Stop fill.** The stop is checked only at Thursday's close, but when it is hit the loss is booked at exactly `credit × stopLossMultiple`. A real resting stop triggers the first time the condor's price touches that level (Wednesday evening or any time Thursday, including on trades that recover by the close), and fills at whatever the market offers then, gaps included.

In-model, P&L falls from +$36.6K at a 1.25× stop fill to +$2.8K at 2.0× and −$116K with no stop. This test replaces both assumptions with real SPXW quotes.

## Trades (fixed by the simulator, not chosen here)

- Run `simulate()` on `scripts/autoresearch/cache/market-data.json` (SPX/VIX daily closes refreshed 2026-12-28) for two configs, and take its trade list as given:
  - **CAND** (2026-12-27 candidate): shortDelta 0.075, wingWidth [withheld], stopLossMultiple 1.25, vixMin [withheld], vixMax [withheld], bsCreditScale 0.70.
  - **BASE** (ic-v1.1, the settings in use): [withheld: live settings].
- Keep trades with entry on or after **2022-03-07** (start of the cached Massive SPXW quote history used in the 2026-12-11 study).
- **Strikes:** the simulator's own strikes (Black-Scholes delta with VIX as volatility, 2 days to expiry), each rounded to the nearest 5 points. Wings at short ∓ wingWidth. This holds strike selection fixed and tests only prices and fills.
- **Expiry:** the Friday two calendar days after the Wednesday entry. If SPXW has no contract for that Friday at the short strikes, the trade is excluded and counted.

## Prices

All quotes are Massive NBBO (`/v3/quotes`), last quote at or before the sample time, America/New_York wall clock.

- **Entry:** Wednesday 15:45. Natural credit = short bids − long asks. Mid credit also recorded. A trade is excluded (and counted) if any leg has no quote in the prior 120 seconds, a short leg has a zero bid, any leg is crossed (bid > ask), or the natural credit is ≤ 0.
- **Monitoring:** every 5 minutes from Wednesday 15:50 to 16:00 and Thursday 09:35 to 15:45, plus Thursday 09:31 to catch the opening gap. At each point: **mark** = short mids − long mids; **natural cost** = short asks − long bids. A leg with no new quote carries its last quote forward.
- **Stop trigger (primary):** the first sample where mark ≥ M × entry natural credit (M = the config's stopLossMultiple). Then the 5 minutes before that sample are re-checked minute by minute and the trigger moves to the first minute that crosses.
- **Stop fill:** natural cost at the trigger minute. This is a market order sent when the stop triggers, the way a resting stop behaves.
- **No trigger:** close at Thursday 15:45 at natural cost (the simulator closes at Thursday's close).
- **Fees:** $1.50 per contract per side, 8 contract-sides per round trip = $12 per lot.

## Measures

Per config, per lot (one condor; the simulator trades 2, so simulator dollars are shown ×0.5 for comparison):

1. **Stop-fill multiple** for stopped trades = fill cost ÷ entry natural credit: median, 90th percentile, maximum, and the share above M.
2. **Stop count**, real versus simulator, on the same trades.
3. **Entry credit**, natural and mid, versus the simulator's Black-Scholes × 0.70 credit.
4. **P&L per lot**, mean, total, and a bootstrap 95% CI (10,000 resamples, seed 7), next to the simulator's P&L on the same trades.

## Verdict (per config, Holm-adjusted across the two configs)

- One-sided t-test of mean per-lot P&L > 0, Holm across CAND and BASE at α = 0.05.
- **PASS:** Holm-adjusted p < 0.05. Profitable on real fills: worth a forward paper test, not live money.
- **FAIL:** bootstrap 95% CI entirely below 0.
- **INDETERMINATE:** anything else.

## Secondary (reported, not tested)

- Stop triggered on natural cost instead of mark.
- No stop: hold to Thursday 15:45, closing at natural.
- Same trades closed at mid instead of natural, to separate the cost of the spread from the cost of the stop.

## Known limits, fixed in advance

- **5-minute sampling misses spikes** that cross the stop and reverse within 5 minutes. A real stop would catch those, so sampling flatters the strategy. Check: re-run a random 20% of trades (seed 7) at 1-minute sampling and report how many stops the 5-minute run missed and what they changed.
- A natural fill at the trigger minute ignores queue and size; one lot is small for SPX, so this is close.
- Wednesday 15:45 is not the simulator's 16:00 close. The 15:45 quote avoids closing-auction noise, and the strikes come from the 16:00 close as the simulator's do.
- Strike rounding to 5 points can move a short strike up to 2.5 points.

## Validation before reporting

- Unit tests for the stop/fill logic, including a negative control: a synthetic path that never touches the stop must never stop out, and one that gaps past it must fill at the gap price, not at M.
- Second-model check (GPT-6 luna, per standing rule) on the script and its raw output, not a summary.
- roborev on the code.

## Erratum (added 2026-12-28, after the results; the rules above are unchanged)

Background item 2 says the simulator books "the loss at exactly `credit × stopLossMultiple`". That sentence is superseded: the simulator closes a stopped trade at a buy-back cost of `credit × stopLossMultiple`, so the booked loss is `credit × (stopLossMultiple − 1)` — 0.25× the credit at a 1.25× stop — with no fees (`scripts/autoresearch/simulate.ts:152–155`). The test itself always compared fills to the buy-back cost, so no rule, threshold or result is affected. The text above is left as originally committed.
