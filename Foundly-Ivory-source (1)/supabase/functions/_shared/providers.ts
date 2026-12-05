import type { Signal } from "./matching.ts";
import {
  configuration,
  vector,
  type Part,
  type Features,
  type ModelKey,
} from "./modelConfig.ts";
import {clipImageEmbedding} from "./providers/clip.ts";
import { google } from "./providers/google.ts";
import { huggingface } from "./providers/huggingface.ts";
export { configuration, vector, type ModelKey } from "./modelConfig.ts";
const registry = {
  flash: google,
  embedding: google,
  siglip: huggingface,
  minilm: huggingface,
};
export async function extract(
  key: ModelKey,
  parts: Part[],
  reserve: () => Promise<void>,
) {
  const c = configuration(key);
  if (!c.enabled || !c.model) throw Error("Disabled or unconfigured");
  if (key === "flash" && !parts.some((p) => "inlineData" in p))
    throw Error("Photo required");
  if(c.useClip)return clipImageEmbedding(parts.find(p=>'inlineData' in p)?.inlineData.data||'',reserve);
  return registry[key](key, parts, reserve);
}
export function compare(key: ModelKey, a: Features, b: Features): Signal {
  const c = configuration(key);
  if (key === "flash") {
    const shared = Object.keys(a.attributes || {}).filter(
      (k) => a.attributes?.[k] && b.attributes?.[k],
    );
    if (!shared.length) return { reason: "No shared visible attributes" };
    const detailField = shared.find(
      (k) =>
        ["markings", "distinctiveFeatures"].includes(k) &&
        a.attributes![k] === b.attributes![k] &&
        a.attributes![k].length >= 5 && !/^(no |none|unknown|unclear|not |n\/a|unavailable)/i.test(a.attributes![k]),
    );
    return {
      distinctive: Boolean(detailField),
      sharedDetail: detailField ? a.attributes![detailField] : undefined,
      reason: "Shared visible attributes: " + shared.join(", "),
      score:
        shared.filter((k) => a.attributes![k] === b.attributes![k]).length /
        shared.length,
      model: c.model,
      version: c.version,
    };
  }
  const left = vector(a.vector, c.dimensions),
    right = vector(b.vector, c.dimensions);
  const dot = left.reduce((s, x, i) => s + x * right[i], 0);
  return {
    score: Math.max(
      0,
      Math.min(1, dot / (Math.hypot(...left) * Math.hypot(...right))),
    ),
    model: c.model,
    version: c.version,
  };
}
