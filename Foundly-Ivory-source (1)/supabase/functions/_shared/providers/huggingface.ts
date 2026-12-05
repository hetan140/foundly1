import {
  type ModelKey,
  type Part,
  type Features,
  configuration,
  env,
  vector,
} from "../modelConfig.ts";
import { post } from "../transport.ts";
export async function huggingface(
  key: ModelKey,
  parts: Part[],
  reserve: () => Promise<void>,
): Promise<Features> {
  const c = configuration(key);
  if (!c.token || !c.url.startsWith("https://"))
    throw Error("Missing configured inference endpoint");
  const input =
    key === "minilm"
      ? parts
          .filter((p) => "text" in p)
          .map((p) => p.text)
          .join(" ")
      : parts.find((p) => "inlineData" in p)?.inlineData.data;
  if (!input) throw Error("Missing input");
  const body = await post(
    c.url,
    { Authorization: "Bearer " + c.token },
    { inputs: input },
    reserve,
    c.model,
  );
  return {
    vector: vector(Array.isArray(body[0]) ? body[0] : body, c.dimensions),
  };
}
