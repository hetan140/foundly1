// Run only on a confirmed free-tier project. A probe consumes API quota.
import { readFile } from "node:fs/promises";
import {
  extract,
  configuration,
} from "../supabase/functions/_shared/providers.ts";
globalThis.Deno = { env: { get: (name) => process.env[name] } };
if (!process.env.GOOGLE_API_KEY)
  throw Error("Set GOOGLE_API_KEY in supabase/.env");
const path = process.argv[2];
if (!path) throw Error("Pass the path to a non-sensitive WebP item photograph");
const parts = [
  {
    inlineData: {
      mimeType: "image/webp",
      data: (await readFile(path)).toString("base64"),
    },
  },
];
for (const key of ["flash", "embedding"]) {
  const prefix = key === "flash" ? "GEMINI_FLASH" : "GEMINI_EMBEDDING";
  process.env[prefix + "_ENABLED"] = "true";
  if(key==="flash")process.env.GEMINI_FLASH_API_KEY ||= process.env.GOOGLE_API_KEY;
  const c = configuration(key);
  const model = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(c.model),
    {
      headers: { "x-goog-api-key": process.env.GOOGLE_API_KEY },
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!model.ok) throw Error(c.model + " metadata HTTP " + model.status);
  const definition = await model.json();
  if (
    definition.name !== "models/" + c.model ||
    !definition.supportedGenerationMethods?.includes(
      key === "flash" ? "generateContent" : "embedContent",
    )
  )
    throw Error("Unsupported model or method");
  for (const input of key === "flash"
    ? [parts]
    : [
        parts,
        [{ text: "Blue canvas backpack" }],
        [...parts, { text: "Blue canvas backpack" }],
      ]) {
    const v = await extract(key, input, async () => {});
    console.log(
      c.model,
      v.vector
        ? "Validated dimensions " + v.vector.length
        : "Validated structured fields " + Object.keys(v.attributes).join(", "),
    );
  }
}
