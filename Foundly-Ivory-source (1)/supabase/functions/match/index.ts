declare const EdgeRuntime: { waitUntil(task: Promise<unknown>): void };
import { policy } from "../_shared/config.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import {
  keys,
  redistributeWeights,
  ruleScore,
  type Signals,
} from "../_shared/matching.ts";
import {
  configuration,
  extract,
  compare,
  type ModelKey,
} from "../_shared/providers.ts";
const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization,apikey,x-client-info,content-type",
};
const json = (v: unknown, status = 200) =>
  Response.json(v, { status, headers: cors });
async function features(row: any, key: ModelKey) {
  const c = configuration(key);
  if (!c.enabled) throw Error("Disabled");
  if (!c.token) throw Error("Missing model credential");
  if (!row.ai_consent) throw Error("Consent required");
  const identity = {
    listing: row.id,
    revision: row.revision,
    component: key,
    model: c.model,
    version: c.version,
  };
  async function readCache() {
    const cached = await db
      .from("ai_cache")
      .select("*")
      .match(identity)
      .maybeSingle();
    if (cached.error) throw Error("Cache unavailable");
    if (cached.data)
      return {
        attributes: cached.data.attributes,
        vector: cached.data.embedding
          ? JSON.parse(cached.data.embedding)
          : undefined,
      };
    return null;
  }
  const hit = await readCache();
  if (hit) return hit;
  const token = crypto.randomUUID();
  const lease = await db.rpc("reserve_feature", {
    p_listing: row.id,
    p_revision: row.revision,
    p_component: key,
    p_model: c.model,
    p_version: c.version,
    p_token: token,
  });
  if (lease.error || !lease.data) throw Error("Feature processing in progress");
  try {
    const existing = await readCache();
    if (existing) return existing;
    const parts: any[] = [{ text: row.title + "\n" + row.description }];
    if (key !== "minilm") {
      const photo = await db.storage
        .from("photos")
        .download(row.owner + "/" + row.id + "/1.webp");
      if (photo.data) {
        const bytes = new Uint8Array(await photo.data.arrayBuffer());
        if (
          bytes.length < 12 ||
          bytes.length > 3145728 ||
          String.fromCharCode(...bytes.slice(0, 4)) !== "RIFF" ||
          String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP"
        )
          throw Error("Invalid photo");
        let binary = "";
        for (let i = 0; i < bytes.length; i += 8192)
          binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        parts.push({
          inlineData: { mimeType: "image/webp", data: btoa(binary) },
        });
      }
    }
    const value = await extract(key, parts, async () => {
      const limit = Number(Deno.env.get("AI_DAILY_LIMIT") || 20);
      if (!Number.isInteger(limit) || limit < 1) throw Error("Usage disabled");
      const r = await db.rpc("reserve_call", { maximum: limit });
      if (r.error || !r.data) throw Error("Daily budget exhausted");
    });
    const saved = await db.from("ai_cache").upsert({
      ...identity,
      attributes: value.attributes,
      embedding: value.vector ? JSON.stringify(value.vector) : null,
    });
    if (saved.error) throw Error("Cache write failed");
    return value;
  } finally {
    await db.from("feature_leases").delete().match(identity).eq("token", token);
  }
}
async function processJob(a: any) {
  const day = new Date(a.day).getTime(),
    iso = (offset: number) =>
      new Date(day + offset * 86400000).toISOString().slice(0, 10);
  let q = db
    .from("listings")
    .select("*")
    .neq("kind", a.kind)
    .neq("owner", a.owner)
    .eq("hidden", false)
    .eq("status", "open");
  if (a.category !== "Other") {
    const sub = a.subcategory.trim();
    if (/^[a-z0-9 -]{3,80}$/i.test(sub)) {
      q = q.or('category.eq.' + a.category + ',category.eq.Other,subcategory.ilike."' + sub + '"');
    } else q = q.in("category", [a.category, "Other"]);
  }
  const rows = await q
    .or(
      "approximate.eq.true,and(day.gte." +
        iso(-policy.candidateWindowDays) +
        ",day.lte." +
        iso(policy.candidateWindowDays) +
        ")" +
        (a.approximate ? ",approximate.eq.false" : ""),
    )
    .order("created_at", { ascending: false })
    .limit(policy.metadataLimit);
  if (rows.error) throw rows.error;
  const pool = new Map((rows.data || []).map((row) => [row.id, row]));
  const cfg = configuration("embedding");
  const similar = new Set<string>();
  if (cfg.enabled && a.ai_consent) {
    try {
      await features(a, "embedding");
      const near = await db.rpc("neighbor_ids", {
        source_id: a.id,
        component_id: "embedding",
        model_id: cfg.model,
        version_id: cfg.version,
        dims: cfg.dimensions,
      });
      for (const r of near.data || []) similar.add(r.id);
      if (similar.size) {
        const extra = await db
          .from("listings")
          .select("*")
          .in("id", [...similar]);
        for (const row of extra.data || []) pool.set(row.id, row);
      }
    } catch {
      /* Metadata candidates still run. */
    }
  }
  const candidates = [...pool.values()]
    .map((b) => ({ b, rule: ruleScore(a, b) }))
    .filter((x) => x.rule.score !== undefined)
    .sort(
      (x, y) =>
        Number(similar.has(y.b.id)) - Number(similar.has(x.b.id)) ||
        Number(y.b.location.toLowerCase() === a.location.toLowerCase()) -
          Number(x.b.location.toLowerCase() === a.location.toLowerCase()) ||
        y.rule.score! - x.rule.score!,
    )
    .slice(0, policy.comparisonLimit);
  let retry = false;
  for (const { b, rule } of candidates) {
    const signals = {} as Signals;
    signals.rules =
      Deno.env.get("RULE_BASED_MATCHING_ENABLED") === "false"
        ? { reason: "Disabled" }
        : rule;
    for (const key of keys) {
      if (key === "rules") continue;
      try {
        const left = await features(a, key),
          right = await features(b, key);
        signals[key] = compare(key, left, right);
      } catch (e) {
        if (
          configuration(key).enabled &&
          e instanceof Error &&
          /timeout|network|HTTP|cooling|budget|response|embedding|attributes|in progress/i.test(
            e.message,
          )
        )
          retry = true;
        signals[key] = {
          reason: e instanceof Error ? e.message.slice(0, 100) : "Unavailable",
        };
      }
    }
    const r = await db.rpc("persist_pair", {
      a: a.id,
      b: b.id,
      ar: a.revision,
      br: b.revision,
      payload: redistributeWeights(signals),
    });
    if (r.error) throw r.error;
  }
  const queue = db.from("jobs");
  const finish = retry
    ? queue.update({
        started: null,
        available_at: new Date(Date.now() + 3600000).toISOString(),
      })
    : queue.delete();
  const done = await finish.eq("listing", a.id).eq("revision", a.revision);
  if (done.error) throw done.error;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(
      /^Bearer /,
      "",
    );
    if (!token) return json({ error: "Sign in required" }, 401);
    const worker =
      !!token && token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const user = worker ? null : (await db.auth.getUser(token)).data.user;
    if (!worker && !user) return json({ error: "Sign in required" }, 401);
    const { id, action } = await req.json();
    let lookup = db.from("listings").select("*").eq("id", id);
    if (!worker) lookup = lookup.eq("owner", user!.id);
    const { data: a, error } = await lookup.maybeSingle();
    if (error) throw error;
    if (!a) return json({ error: "Listing unavailable" }, 404);
    if (a.hidden || a.status !== "open") {
      if (worker)
        await db
          .from("jobs")
          .delete()
          .eq("listing", id)
          .eq("revision", a.revision);
      return json({ status: "Closed" });
    }
    if (action === "describe") {
      if (!a.ai_consent)
        return json(
          { error: "Edit your listing to allow external AI analysis." },
          400,
        );
      try {
        const result = await features(a, "flash");
        return json({
          attributes: result.attributes,
          description: Object.entries(result.attributes || {})
            .filter(([, v]) => v)
            .map(([k, v]) => k + ": " + v)
            .join(". "),
        });
      } catch {
        return json(
          {
            error:
              "Image analysis is unavailable. Check the photo and provider configuration.",
          },
          422,
        );
      }
    }
    const lease = await db
      .from("jobs")
      .update({ started: new Date().toISOString() })
      .eq("listing", id)
      .eq("revision", a.revision)
      .lte("available_at", new Date().toISOString())
      .or(
        "started.is.null,started.lt." +
          new Date(Date.now() - 300000).toISOString(),
      )
      .select()
      .maybeSingle();
    if (lease.error) throw lease.error;
    if (!lease.data) return json({ status: "Already queued or processed" });
    EdgeRuntime.waitUntil(
      processJob(a).catch(() => console.error("Matching job interrupted", id)),
    );
    return json({ status: "Processing" }, 202);
  } catch {
    return json({ error: "Unable to process request" }, 400);
  }
});
