/**
 * SPX Iron Condor simulator — core backtest engine for autoresearch loop.
 *
 * Entry: Wednesday (2 DTE), exit: Thursday (1 DTE) or Friday (0 DTE).
 * Black-Scholes pricing with VIX as volatility input.
 */

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SimConfig {
  shortDelta: number;
  wingWidth: number;
  profitTargetPct: number;
  stopLossMultiple: number;
  vixMin: number;
  vixMax: number;
  bsCreditScale: number;
}

export interface DayBar {
  date: string;
  close: number;
}

export interface TradeSummary {
  date: string;
  spxEntry: number;
  vix: number;
  credit: number;
  pnl: number;
  exitReason: "profit_target" | "stop_loss" | "time_exit";
}

export interface SimResult {
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  totalPnl: number;
  avgPnlPerTrade: number;
  annualReturn: number;
  maxDrawdown: number;
  sharpeRatio: number;
  score: number;
  trades: TradeSummary[];
}

// ── Black-Scholes primitives ──────────────────────────────────────────────────

function normCdf(x: number): number {
  const a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741;
  const a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911;
  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + p * x);
  const y = 1 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

function bsPrice(S: number, K: number, T: number, r: number, sigma: number, isCall: boolean): number {
  if (T <= 1e-9) return isCall ? Math.max(S - K, 0) : Math.max(K - S, 0);
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * sqrtT);
  const d2 = d1 - sigma * sqrtT;
  if (isCall) return S * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2);
  return K * Math.exp(-r * T) * normCdf(-d2) - S * normCdf(-d1);
}

function bsDelta(S: number, K: number, T: number, r: number, sigma: number, isCall: boolean): number {
  if (T <= 1e-9) return isCall ? (S > K ? 1 : 0) : (S < K ? -1 : 0);
  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  return isCall ? normCdf(d1) : normCdf(d1) - 1;
}

/** Binary search for the strike with |delta| ≈ target. */
function findStrike(S: number, T: number, r: number, sigma: number, targetDelta: number, isCall: boolean): number {
  let lo = S * 0.50, hi = S * 1.50;
  for (let i = 0; i < 64; i++) {
    const mid = (lo + hi) / 2;
    const d = Math.abs(bsDelta(S, mid, T, r, sigma, isCall));
    if (isCall ? (d > targetDelta) : (d < targetDelta)) lo = mid;
    else hi = mid;
  }
  return Math.round((lo + hi) / 2);
}

/** IC spread value: (short_put - long_put + short_call - long_call). Positive = debit to close. */
function icValue(S: number, shortPut: number, longPut: number, shortCall: number, longCall: number, T: number, r: number, sigma: number): number {
  return (
    bsPrice(S, shortPut, T, r, sigma, false) -
    bsPrice(S, longPut,  T, r, sigma, false) +
    bsPrice(S, shortCall, T, r, sigma, true)  -
    bsPrice(S, longCall,  T, r, sigma, true)
  );
}

// ── Simulation ────────────────────────────────────────────────────────────────

const ACCOUNT_SIZE = 22_800;
const CONTRACTS = 2;
const SPX_MULT = 100;
const RISK_FREE_RATE = 0.04;

export function simulate(config: SimConfig, spx: DayBar[], vix: DayBar[]): SimResult {
  // Build a date-indexed VIX map for O(1) lookup
  const vixMap = new Map<string, number>();
  for (const bar of vix) {
    if (bar.close != null) vixMap.set(bar.date, bar.close);
  }

  const trades: TradeSummary[] = [];
  const equity: number[] = [ACCOUNT_SIZE];
  let balance = ACCOUNT_SIZE;
  const r = RISK_FREE_RATE;

  // Iterate every SPX bar looking for Wednesday entries
  for (let i = 0; i < spx.length - 2; i++) {
    // Only enter on Wednesdays (UTC day 3)
    const utcDay = new Date(spx[i].date).getUTCDay();
    if (utcDay !== 3) continue;

    const vixVal = vixMap.get(spx[i].date);
    if (!vixVal || vixVal < config.vixMin || vixVal > config.vixMax) continue;

    const spxEntry = spx[i].close;
    const sigma = vixVal / 100;
    const T_entry = 2 / 365;

    // Find strikes
    const shortPut  = findStrike(spxEntry, T_entry, r, sigma, config.shortDelta, false);
    const longPut   = shortPut  - config.wingWidth;
    const shortCall = findStrike(spxEntry, T_entry, r, sigma, config.shortDelta, true);
    const longCall  = shortCall + config.wingWidth;

    const credit = icValue(spxEntry, shortPut, longPut, shortCall, longCall, T_entry, r, sigma) * config.bsCreditScale;
    if (credit <= 0.01) continue; // No meaningful credit

    // Thursday exit (i+1): check profit target / stop loss
    const spxThur = spx[i + 1]?.close;
    if (!spxThur) continue;

    const T_thur = 1 / 365;
    const thurValue = icValue(spxThur, shortPut, longPut, shortCall, longCall, T_thur, r, sigma);

    let pnl: number;
    let exitReason: TradeSummary["exitReason"];

    if (thurValue <= credit * config.profitTargetPct) {
      // Profit target hit: close at actual Thursday value
      pnl = (credit - thurValue) * CONTRACTS * SPX_MULT;
      exitReason = "profit_target";
    } else if (thurValue >= credit * config.stopLossMultiple) {
      // Stop loss hit: limit order was resting at credit × stopLossMultiple.
      // Cap the loss at that level — models a resting stop order, not Thursday close.
      pnl = (credit - credit * config.stopLossMultiple) * CONTRACTS * SPX_MULT;
      exitReason = "stop_loss";
    } else {
      // Time exit: close at Thursday value (1 DTE) — neither target nor stop triggered
      pnl = (credit - thurValue) * CONTRACTS * SPX_MULT;
      exitReason = "time_exit";
    }

    balance += pnl;
    equity.push(balance);
    trades.push({ date: spx[i].date, spxEntry, vix: vixVal, credit, pnl, exitReason });
  }

  if (trades.length === 0) {
    return { totalTrades: 0, wins: 0, losses: 0, winRate: 0, totalPnl: 0, avgPnlPerTrade: 0, annualReturn: 0, maxDrawdown: 0, sharpeRatio: -999, score: -999, trades: [] };
  }

  // ── Metrics ─────────────────────────────────────────────────────────────────
  const wins    = trades.filter(t => t.pnl > 0).length;
  const losses  = trades.length - wins;
  const winRate = wins / trades.length;
  const totalPnl = balance - ACCOUNT_SIZE;
  const avgPnlPerTrade = totalPnl / trades.length;

  // CAGR: compound annual return based on actual date span
  const firstDate = new Date(trades[0].date).getTime();
  const lastDate  = new Date(trades[trades.length - 1].date).getTime();
  const numYears  = Math.max((lastDate - firstDate) / (365.25 * 24 * 60 * 60 * 1000), 0.1);
  const annualReturn = Math.pow(balance / ACCOUNT_SIZE, 1 / numYears) - 1;

  // Max drawdown on equity curve
  let peak = ACCOUNT_SIZE;
  let maxDrawdown = 0;
  for (const eq of equity) {
    if (eq > peak) peak = eq;
    const dd = (peak - eq) / peak;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }

  // Sharpe: annualized from per-trade returns (baseline account = ACCOUNT_SIZE, ignore compounding)
  const tradeReturns = trades.map(t => t.pnl / ACCOUNT_SIZE);
  const meanReturn  = tradeReturns.reduce((a, b) => a + b, 0) / tradeReturns.length;
  const variance    = tradeReturns.reduce((a, b) => a + (b - meanReturn) ** 2, 0) / tradeReturns.length;
  const stdReturn   = Math.sqrt(variance);
  const tradesPerYear = trades.length / numYears;
  const weeklyRFR   = RISK_FREE_RATE / 52;
  const sharpeRatio = stdReturn > 1e-9
    ? (meanReturn - weeklyRFR) / stdReturn * Math.sqrt(tradesPerYear)
    : 0;

  // Hard constraint violations → score = -999
  // (winRate 55% floor calibrated to 5-year backtest period including 2022 bear market)
  const violated =
    config.shortDelta    > 0.10  ||
    config.bsCreditScale > 0.80  ||
    maxDrawdown          > 0.30  ||
    winRate              < 0.55  ||
    totalPnl             < 0;

  const score = violated ? -999 : sharpeRatio;

  return { totalTrades: trades.length, wins, losses, winRate, totalPnl, avgPnlPerTrade, annualReturn, maxDrawdown, sharpeRatio, score, trades };
}
