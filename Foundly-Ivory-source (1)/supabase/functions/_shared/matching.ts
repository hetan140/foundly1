import { policy } from "./config.ts";
export const weights = {
  flash: 30,
  embedding: 30,
  siglip: 15,
  minilm: 10,
  rules: 15,
};
export type Key = keyof typeof weights;
export const keys = Object.keys(weights) as Key[];
export type Signal = {
  score?: number;
  distinctive?: boolean;
  sharedDetail?: string;
  reason?: string;
  model?: string;
  version?: string;
};
export type Signals = Record<Key, Signal>;
export function redistributeWeights(results: Signals) {
  const valid = keys.filter(
    (k) =>
      Number.isFinite(results[k].score) &&
      results[k].score! >= 0 &&
      results[k].score! <= 1,
  );
  const coverage = valid.reduce((n, k) => n + weights[k], 0);
  const adjusted = Object.fromEntries(
    keys.map((k) => [
      k,
      valid.includes(k) ? weights[k] + (100 - coverage) / valid.length : 0,
    ]),
  ) as Record<Key, number>;
  if (
    valid.length &&
    Math.abs(Object.values(adjusted).reduce((a, b) => a + b, 0) - 100) > 1e-8
  )
    throw Error("Invalid weights");
  const score = valid.length
    ? valid.reduce((n, k) => n + adjusted[k] * results[k].score!, 0) / 100
    : null;
  // Generic colour, shape and visual embeddings can describe the same evidence.
  const distinctive =
    valid.includes("flash") && results.flash.distinctive === true;
  const corroborated =
    distinctive && valid.includes("rules") && results.rules.score! >= 0.7;
  const notify =
    corroborated &&
    coverage >= policy.mediumCoverage &&
    score !== null &&
    score >= 0.8;
  return {
    notify,
    score,
    coverage,
    adjusted,
    components: Object.fromEntries(
      keys.map((k) => [
        k,
        {
          ...results[k],
          component: k,
          originalWeight: weights[k],
          available: valid.includes(k),
        },
      ]),
    ),
    uncertainty:
      coverage < policy.mediumCoverage || !corroborated
        ? "High"
        : coverage < policy.reliableCoverage
          ? "Moderate"
          : "Review required",
    rank:
      score === null
        ? 0
        : score * (0.5 + coverage / 200) * (corroborated ? 1 : 0.85),
  };
}
export type Item = {
  kind: string;
  category: string;
  subcategory: string;
  day: string;
  approximate: boolean;
  primary_colour: string;
  secondary_colour: string;
};
const groups = [
  ["navy", "blue", "teal"],
  ["grey", "silver", "gray"],
  ["brown", "tan", "beige"],
  ["red", "maroon", "pink"],
];
export function ruleScore(
  a: Item,
  b: Item,
  window = policy.dateWindowDays,
): Signal {
  if (a.kind === b.kind) return { reason: "Same listing type" };
  const unknown = [a.category, b.category].includes("Other");
  const sub = a.subcategory.trim().toLowerCase();
  const sharedSub = sub.length >= 3 && sub === b.subcategory.trim().toLowerCase() && !["other","unknown","none"].includes(sub);
  if (a.category !== b.category && !unknown && !sharedSub)
    return { reason: "Incompatible categories" };
  const category = unknown || a.category !== b.category
    ? 0.5
    : a.subcategory && b.subcategory && a.subcategory !== b.subcategory
      ? 0.7
      : 1;
  const gap =
    ((Date.parse(b.day) - Date.parse(a.day)) / 86400000) *
    (a.kind === "lost" ? 1 : -1);
  if (!Number.isFinite(gap)) return { reason: "Invalid date" };
  const date =
    a.approximate || b.approximate
      ? Math.max(0.35, 1 - Math.abs(gap) / (window * 2))
      : gap < 0
        ? 0
        : Math.max(0, 1 - gap / window);
  const colours = (i: Item) =>
    [i.primary_colour, i.secondary_colour]
      .map((x) => x.trim().toLowerCase())
      .filter((x) => x && x !== "unknown");
  const left = colours(a),
    right = colours(b);
  const colour =
    !left.length || !right.length
      ? 0.5
      : left.some((x) => right.includes(x))
        ? 1
        : groups.some(
              (g) =>
                left.some((x) => g.includes(x)) &&
                right.some((x) => g.includes(x)),
            )
          ? 0.65
          : 0;
  return {
    score:
      category * policy.categoryWeight +
      date * policy.dateWeight +
      colour * policy.colourWeight,
    reason:
      "Category " +
      category.toFixed(2) +
      " · date " +
      date.toFixed(2) +
      " · colour " +
      colour.toFixed(2),
  };
}
