import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extract,
  configuration,
  compare,
  vector,
} from "../supabase/functions/_shared/providers.ts";
const env: Record<string, string> = {};
Object.assign(globalThis, { Deno: { env: { get: (k: string) => env[k] } } });
test("Disabled, missing key, malformed and zero vectors", async () => {
  env.GEMINI_EMBEDDING_ENABLED="false";
  await assert.rejects(
    () => extract("embedding", [], async () => {}),
    /Disabled/,
  );
  Object.assign(env, {
    GEMINI_EMBEDDING_ENABLED: "true",
    GEMINI_EMBEDDING_MODEL: "test",
  });
  await assert.rejects(
    () => extract("embedding", [], async () => {}),
    /credential/,
  );
  for (const v of [[], [0, 0], [1, Infinity], [1, "2"]])
    assert.throws(() => vector(v, 2));
});
test("Provider failure, cooldown and recovery under a replacement model (simulated)", async () => {
  const original = globalThis.fetch;
  try {
    env.GOOGLE_API_KEY = "test-only";
    globalThis.fetch = async () => new Response(null, { status: 429 });
    await assert.rejects(
      () => extract("embedding", [{ text: "bag" }], async () => {}),
      /429/,
    );
    await assert.rejects(
      () => extract("embedding", [{ text: "bag" }], async () => {}),
      /cooling/,
    );
    env.GEMINI_EMBEDDING_MODEL = "replacement";
    const values = Array(configuration("embedding").dimensions).fill(1);
    globalThis.fetch = async () => Response.json({ embedding: { values } });
    const x = await extract("embedding", [{ text: "bag" }], async () => {});
    assert.ok(compare("embedding", x, x).score! > 0.999);
    globalThis.fetch = async () => Response.json({ embedding: { values: [] } });
    await assert.rejects(
      () => extract("embedding", [], async () => {}),
      /Invalid embedding/,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("Flash rejects invalid credentials, unsupported model, malformed attributes and mismatched identity (simulated)", async () => {
  const original = globalThis.fetch;
  const input = [{ inlineData: { mimeType: "image/webp", data: "fixture" } }];
  try {
    Object.assign(env, {
      GOOGLE_API_KEY: "test-only",
      GEMINI_FLASH_API_KEY:"test-only", GEMINI_FLASH_ENABLED: "true",
    });
    for (const status of [401, 403, 404]) {
      env.GEMINI_FLASH_MODEL = "test-" + status;
      globalThis.fetch = async () => new Response(null, { status });
      await assert.rejects(
        () => extract("flash", input, async () => {}),
        new RegExp(String(status)),
      );
    }
    env.GEMINI_FLASH_MODEL = "flash-test";
    globalThis.fetch = async () =>
      Response.json({ modelVersion: "another-model" });
    await assert.rejects(
      () => extract("flash", input, async () => {}),
      /mismatch/,
    );
    globalThis.fetch = async () => Response.json({ candidates: [] });
    await assert.rejects(
      () => extract("flash", input, async () => {}),
      /attributes/,
    );
    const fields = {
      category: "bag",
      colour: "navy",
      brand: "",
      material: "canvas",
      markings: "star patch",
      shape: "",
      design: "",
      distinctiveFeatures: "",
    };
    globalThis.fetch = async () =>
      Response.json({
        modelVersion: "flash-test",
        candidates: [
          { content: { parts: [{ text: JSON.stringify(fields) }] } },
        ],
      });
    const x = await extract("flash", input, async () => {});
    assert.equal(compare("flash", x, x).score, 1);
    assert.equal(compare("flash", x, x).distinctive, true);
  } finally {
    globalThis.fetch = original;
  }
});
test("Timeout is bounded and a provider can recover after cooldown (simulated)", async () => {
  const original = globalThis.fetch,
    clock = Date.now;
  try {
    env.GEMINI_EMBEDDING_MODEL = "timeout-test";
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts++;
      throw new DOMException("test", "TimeoutError");
    };
    await assert.rejects(
      () => extract("embedding", [{ text: "bag" }], async () => {}),
      /timeout/,
    );
    assert.equal(attempts, 2);
    Date.now = () => clock() + 120000;
    globalThis.fetch = async () =>
      Response.json({ embedding: { values: Array(768).fill(1) } });
    assert.equal(
      (await extract("embedding", [{ text: "bag" }], async () => {})).vector
        ?.length,
      768,
    );
  } finally {
    globalThis.fetch = original;
    Date.now = clock;
  }
});
test('Blank independent credentials leave the visual slot unavailable; CLIP uses the same slot',async()=>{
 for(const k of ['SIGLIP_API_KEY','CLIP_API_KEY','SIGLIP_ENABLED','CLIP_ENABLED'])delete env[k]
 assert.equal(configuration('siglip').enabled,false)
 env.CLIP_API_KEY='fixture';env.CLIP_API_URL='https://fixture.invalid/clip'
 assert.equal(configuration('siglip').useClip,true)
 const original=globalThis.fetch
 try{globalThis.fetch=async()=>Response.json(Array(512).fill(1))
 const x=await extract('siglip',[{inlineData:{mimeType:'image/webp',data:'fixture'}}],async()=>{})
 assert.equal(x.vector?.length,512);assert.equal(compare('siglip',x,x).model,'openai/clip-vit-base-patch32')
 }finally{globalThis.fetch=original}
})
