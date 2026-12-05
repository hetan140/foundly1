import {
  type ModelKey,
  type Part,
  type Features,
  configuration,
  env,
  vector,
  prompts,
} from "../modelConfig.ts";
import { post } from "../transport.ts";
export async function google(
  key: ModelKey,
  parts: Part[],
  reserve: () => Promise<void>,
): Promise<Features> {
  const c = configuration(key),
    token = c.token;
  if (!token) throw Error("Missing Google credential");
  const flash = key === "flash",
    method = flash ? "generateContent" : "embedContent";
  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(c.model) +
    ":" +
    method;
  const payload = flash
    ? {
        systemInstruction: { parts: [{ text: prompts.attributes }] },
        contents: [{ parts }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0,
        },
      }
    : {
        model: "models/" + c.model,
        content: { parts },
        outputDimensionality: c.dimensions,
      };
  const body = await post(
    url,
    { "x-goog-api-key": token },
    payload,
    reserve,
    c.model,
  );
  if (
    body.modelVersion &&
    body.modelVersion !== c.model &&
    !body.modelVersion.startsWith(c.model + "-")
  )
    throw Error("Provider model mismatch");
  if (!flash) return { vector: vector(body.embedding?.values, c.dimensions) };
  const obj = JSON.parse(
    body.candidates?.[0]?.content?.parts
      ?.map((p: { text?: string }) => p.text || "")
      .join("") || "null",
  );
  const fields = [
    "category",
    "colour",
    "brand",
    "material",
    "shape",
    "markings",
    "design",
    "distinctiveFeatures",
  ];
  if (
    !obj ||
    !fields.every((k) => typeof obj[k] === "string" && obj[k].length <= 200) ||
    !fields.some((k) => obj[k].trim())
  )
    throw Error("Invalid attributes");
  return {
    attributes: Object.fromEntries(
      fields.map((k) => [k, obj[k].trim().toLowerCase()]),
    ),
  };
}
