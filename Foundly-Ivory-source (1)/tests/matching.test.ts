import test from "node:test";
import assert from "node:assert/strict";
import {
  keys,
  weights,
  redistributeWeights,
  ruleScore,
} from "../supabase/functions/_shared/matching.ts";
import type { Signals } from "../supabase/functions/_shared/matching.ts";
for (let mask = 0; mask < 32; mask++)
  test("Availability mask " + mask, () => {
    const signals = Object.fromEntries(
      keys.map((k, i) => [
        k,
        (mask >> i) & 1 ? { score: 0 } : { reason: "offline" },
      ]),
    ) as Signals;
    const r = redistributeWeights(signals),
      active = keys.filter((k) => signals[k].score === 0);
    const coverage = active.reduce((n, k) => n + weights[k], 0);
    assert.equal(r.coverage, coverage);
    assert.equal(r.score, active.length ? 0 : null);
    for (const k of keys)
      assert.equal(
        r.adjusted[k],
        active.includes(k) ? weights[k] + (100 - coverage) / active.length : 0,
      );
    assert.deepEqual(r, redistributeWeights(signals));
  });
const lost = {
  kind: "lost",
  category: "Bags",
  subcategory: "",
  day: "2026-01-01",
  approximate: false,
  primary_colour: "red",
  secondary_colour: "",
};
const found = { ...lost, kind: "found" };
test("Rule sequence and uncertain fields", () => {
  assert.equal(ruleScore(lost, found).score, 1);
  assert.equal(
    ruleScore(lost, { ...found, primary_colour: "blue" }).score,
    0.8,
  );
  assert.equal(ruleScore(lost, { ...found, day: "2025-12-01" }).score, 0.7);
  assert.equal(
    ruleScore(lost, { ...found, category: "Electronics" }).score,
    undefined,
  );
  assert.ok(
    ruleScore(lost, { ...found, day: "2025-12-01", approximate: true }).score! >
      0.7,
  );
});
test("Recovery restores base weights and refuses unusable numbers", () => {
  const all = Object.fromEntries(keys.map((k) => [k, { score: 1 }])) as Signals;
  all.embedding = { score: NaN };
  all.minilm = { score: -0.1 };
  all.siglip = { score: Infinity };
  let r = redistributeWeights(all);
  assert.equal(r.adjusted.flash, 57.5);
  assert.equal(r.adjusted.rules, 42.5);
  for (const key of keys) all[key] = { score: 1 };
  r = redistributeWeights(all);
  assert.deepEqual(r.adjusted, weights);
  assert.equal(r.coverage, 100);
});
test("Identical common items still have high uncertainty without independent signals", () => {
  const signals = Object.fromEntries(
    keys.map((k) => [k, { reason: "Disabled" }]),
  ) as Signals;
  signals.rules = ruleScore(lost, found);
  const r = redistributeWeights(signals);
  assert.equal(r.score, 1);
  assert.equal(r.coverage, 15);
  assert.equal(r.uncertainty, "High");
});
