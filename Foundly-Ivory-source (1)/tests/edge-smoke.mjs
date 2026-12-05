// Requires a local Supabase stack. Runs no operations on a remote host.
import { createClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";
const url = process.env.SUPABASE_URL,
  service = process.env.SUPABASE_SERVICE_ROLE_KEY,
  anon = process.env.VITE_SUPABASE_ANON_KEY;
if (
  !url ||
  !["localhost", "127.0.0.1"].includes(new URL(url).hostname) ||
  !service ||
  !anon
)
  throw Error("Local URL, service-role key and anon key required.");
const client = (k) =>
  createClient(url, k, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const root = client(service),
  ids = [];
function ok(r) {
  if (r.error) throw r.error;
  return r.data;
}
try {
  const users = [];
  for (let i = 0; i < 2; i++) {
    const email = crypto.randomUUID() + "@example.test",
      password = crypto.randomUUID();
    ids.push(
      ok(
        await root.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
        }),
      ).user.id,
    );
    const c = client(anon);
    ok(await c.auth.signInWithPassword({ email, password }));
    users.push(c);
  }
  const listings = [];
  for (const [i, c] of users.entries()) {
    const row = ok(
      await c
        .from("listings")
        .insert({
          kind: i ? "found" : "lost",
          title: "Blue backpack",
          description: "Local integration fixture",
          category: "Bags",
          day: "2026-10-14",
          primary_colour: "blue",
          location: "Library",
        })
        .select()
        .single(),
    );
    listings.push(row);
  }
  const path = ids[0] + "/" + listings[0].id + "/1.webp";
  const bytes = Buffer.from(
    "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA",
    "base64",
  );
  ok(
    await users[0].storage
      .from("photos")
      .upload(path, bytes, { contentType: "image/webp" }),
  );
  try {
    assert.equal(
      ok(await users[1].storage.from("photos").download(path)).size,
      bytes.length,
    );
    ok(
      await users[1].functions.invoke("match", {
        body: { id: listings[1].id },
      }),
    );
    let m;
    for (let i = 0; i < 30 && !m; i++) {
      m = ok(
        await users[0]
          .from("matches")
          .select("result")
          .eq("source", listings[0].id)
          .maybeSingle(),
      );
      if (!m) await new Promise((r) => setTimeout(r, 500));
    }
    assert.equal(m?.result.coverage, 15);
    assert.equal(m.result.adjusted.rules, 100);
    ok(
      await users[1]
        .from("messages")
        .insert({
          recipient: ids[0],
          listing: listings[0].id,
          body: "I found it",
        }),
    );
    assert.equal(
      ok(await users[0].from("notifications").select("id")).length,
      1,
    );
    console.log(
      "Local Auth, REST, Storage, Edge, matching, messages and notices passed.",
    );
  } finally {
    ok(await users[0].storage.from("photos").remove([path]));
  }
} finally {
  for (const id of ids) {
    await root.from("listings").delete().eq("owner", id);
    ok(await root.auth.admin.deleteUser(id));
  }
}
