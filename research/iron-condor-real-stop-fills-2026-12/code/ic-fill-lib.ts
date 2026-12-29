// Pure logic for the real-quote stop-fill test of the autoresearch iron condor.
// Rules are pre-registered in docs/research/2026-12-28-ic-real-stop-fills-prereg.md: do not tune them here.
// Public copy: the private repo imports this type from ./lib, which also holds settings for other studies, so it is inlined here.
export interface Quote {
  bid: number;
  ask: number;
  tsNs: number; // quote timestamp, ns since epoch
}

/** Legs in a fixed order: short put, long put, short call, long call. */
export type Legs = [Quote, Quote, Quote, Quote];
export interface Snap { tMs: number; legs: Legs }
export type Trigger = "mark" | "natural";

const m = (q: Quote) => (q.bid + q.ask) / 2;

/** Credit received selling the condor at natural: short bids − long asks. */
export const entryNatural = ([sp, lp, sc, lc]: Legs) => sp.bid - lp.ask + sc.bid - lc.ask;
export const entryMid = ([sp, lp, sc, lc]: Legs) => m(sp) - m(lp) + m(sc) - m(lc);
/** Cost to buy the condor back at natural: short asks − long bids. */
export const closeNatural = ([sp, lp, sc, lc]: Legs) => sp.ask - lp.bid + sc.ask - lc.bid;
export const closeMid = entryMid;

export const costFor = (legs: Legs, trigger: Trigger) => (trigger === "mark" ? closeMid(legs) : closeNatural(legs));

/** Index of the first snapshot whose trigger cost reaches the threshold, or -1. */
export function firstCross(snaps: Snap[], threshold: number, trigger: Trigger): number {
  for (let i = 0; i < snaps.length; i++) if (costFor(snaps[i].legs, trigger) >= threshold) return i;
  return -1;
}

export interface Outcome {
  stopped: boolean;
  exitLegs: Legs;
  exitTMs: number;
  exitCost: number; // per-share cost paid to close, natural
  exitCostMid: number;
}

/**
 * Resolve one trade. `coarse` are the 5-minute samples in time order (the last is the time exit).
 * `refine(i)` returns the 1-minute samples strictly after coarse[i-1] (or after entry, for i = 0) and up to
 * and including coarse[i]'s time, so the trigger moves to the first minute that crosses. A gap past the stop fills at the gap.
 */
export async function resolve(
  coarse: Snap[], threshold: number, trigger: Trigger, refine: (i: number) => Promise<Snap[]>,
): Promise<Outcome> {
  if (coarse.length === 0) throw new Error("no samples");
  const i = firstCross(coarse, threshold, trigger);
  if (i < 0) {
    const last = coarse[coarse.length - 1];
    return { stopped: false, exitLegs: last.legs, exitTMs: last.tMs, exitCost: closeNatural(last.legs), exitCostMid: closeMid(last.legs) };
  }
  let hit = coarse[i];
  {
    const fine = await refine(i);
    const j = firstCross(fine, threshold, trigger);
    if (j >= 0 && fine[j].tMs <= coarse[i].tMs) hit = fine[j];
  }
  return { stopped: true, exitLegs: hit.legs, exitTMs: hit.tMs, exitCost: closeNatural(hit.legs), exitCostMid: closeMid(hit.legs) };
}

/** Per-lot dollars: (credit − cost) × 100 − round-trip fees. */
export const lotPnl = (credit: number, cost: number, feesPerLot: number) => (credit - cost) * 100 - feesPerLot;

/** One-sided p for mean > 0 from a t statistic (normal approximation is fine at n ≥ 100; Student-t otherwise). */
export function oneSidedP(xs: number[]): number {
  const n = xs.length;
  const mu = xs.reduce((s, x) => s + x, 0) / n;
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mu) ** 2, 0) / (n - 1));
  const t = mu / (sd / Math.sqrt(n));
  return 1 - studentCdf(t, n - 1);
}

/** Student-t CDF via the regularized incomplete beta function. */
export function studentCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const ib = incBeta(x, df / 2, 0.5);
  return t >= 0 ? 1 - 0.5 * ib : 0.5 * ib;
}
function incBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbeta = lgamma(a + b) - lgamma(a) - lgamma(b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b + lbeta);
  if (x < (a + 1) / (a + b + 2)) return (front * cf(x, a, b)) / a;
  return 1 - (front * cf(1 - x, b, a)) / b;
}
function cf(x: number, a: number, b: number): number {
  let c = 1, d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let k = 1; k < 300; k++) {
    const k2 = 2 * k;
    let aa = (k * (b - k) * x) / ((a + k2 - 1) * (a + k2));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d; h *= d * c;
    aa = (-(a + k) * (a + b + k) * x) / ((a + k2) * (a + k2 + 1));
    d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-12) break;
  }
  return h;
}
function lgamma(z: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Holm step-down adjusted p-values, in the input order. */
export function holm(ps: number[]): number[] {
  const order = ps.map((p, i) => [p, i] as const).sort((a, b) => a[0] - b[0]);
  const out = new Array(ps.length).fill(0);
  let running = 0;
  order.forEach(([p, i], rank) => { running = Math.max(running, Math.min(1, p * (ps.length - rank))); out[i] = running; });
  return out;
}
