import { expect, test } from "bun:test";
import { closeNatural, entryNatural, firstCross, holm, oneSidedP, resolve, studentCdf, type Legs, type Snap } from "./ic-fill-lib";

const q = (bid: number, ask: number) => ({ bid, ask, tsNs: 0 });
// A condor whose mark is `mark`: all value in the short put, longs worthless. Natural adds a 0.10 spread.
const legsAt = (mark: number): Legs => [q(mark - 0.05, mark + 0.05), q(0, 0.05), q(0, 0.05), q(0, 0.05)];
const snap = (tMs: number, mark: number): Snap => ({ tMs, legs: legsAt(mark) });
const noRefine = async () => [] as Snap[];

test("natural credit and cost use the right side of each leg", () => {
  const legs: Legs = [q(1.0, 1.2), q(0.1, 0.2), q(0.9, 1.1), q(0.05, 0.15)];
  expect(entryNatural(legs)).toBeCloseTo(1.0 - 0.2 + 0.9 - 0.15);
  expect(closeNatural(legs)).toBeCloseTo(1.2 - 0.1 + 1.1 - 0.05);
});

test("negative control: a path that never reaches the stop never stops, and exits at the last sample", async () => {
  const path = [snap(1, 1.0), snap(2, 1.2), snap(3, 1.24), snap(4, 0.4)];
  const out = await resolve(path, 1.25, "mark", noRefine);
  expect(out.stopped).toBe(false);
  expect(out.exitTMs).toBe(4);
  expect(out.exitCost).toBeCloseTo(closeNatural(path[3].legs));
});

test("a gap past the stop fills at the gap price, not at the stop level", async () => {
  const path = [snap(1, 1.0), snap(2, 4.0), snap(3, 0.2)];
  const out = await resolve(path, 1.25, "mark", async () => [snap(2, 4.0)]);
  expect(out.stopped).toBe(true);
  expect(out.exitCost).toBeGreaterThan(4.0); // natural, above the 4.0 mark, far above 1.25
});

test("refinement moves the trigger to the first crossing minute", async () => {
  const coarse = [snap(0, 1.0), snap(5, 2.0)];
  const fine = [snap(1, 1.1), snap(2, 1.3), snap(3, 1.6), snap(4, 1.8), snap(5, 2.0)];
  const out = await resolve(coarse, 1.25, "mark", async () => fine);
  expect(out.exitTMs).toBe(2);
  expect(out.exitCost).toBeCloseTo(closeNatural(fine[1].legs));
});

test("a trigger at the first sample is also refined (pre-registration: every trigger)", async () => {
  let asked = -1;
  const out = await resolve([snap(5, 2.0), snap(10, 1.0)], 1.25, "mark", async (i) => { asked = i; return [snap(2, 1.4), snap(5, 2.0)]; });
  expect(asked).toBe(0);
  expect(out.exitTMs).toBe(2);
});

test("a trade that recovers by the close still stops if it touched the level", async () => {
  const out = await resolve([snap(0, 1.0), snap(5, 1.3), snap(10, 0.1)], 1.25, "mark", noRefine);
  expect(out.stopped).toBe(true);
  expect(out.exitTMs).toBe(5);
});

test("natural trigger fires earlier than mark trigger on the same path", () => {
  const path = [snap(0, 1.0), snap(1, 1.22), snap(2, 1.3)];
  expect(firstCross(path, 1.25, "natural")).toBe(1); // 1.22 mark + spread ≥ 1.25
  expect(firstCross(path, 1.25, "mark")).toBe(2);
});

test("stats: t CDF, one-sided p and Holm", () => {
  expect(studentCdf(0, 10)).toBeCloseTo(0.5);
  expect(studentCdf(2.228, 10)).toBeCloseTo(0.975, 3);
  expect(oneSidedP([1, 1, 1, 1, 1.1, 0.9])).toBeLessThan(0.001);
  expect(oneSidedP([-1, -1.1, -0.9, -1, -1.05])).toBeGreaterThan(0.99);
  expect(holm([0.01, 0.04])).toEqual([0.02, 0.04]);
  expect(holm([0.04, 0.01])).toEqual([0.04, 0.02]);
});
