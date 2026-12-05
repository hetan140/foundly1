// Run on a trusted backend machine only. Polls pending work even after a tab closes.
import { createClient } from "@supabase/supabase-js";
const url = process.env.SUPABASE_URL,
  secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !secret)
  throw Error("Set backend SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
const db = createClient(url, secret, { auth: { persistSession: false } });
async function poll() {
  const { data, error } = await db
    .from("jobs")
    .select("listing")
    .lte("available_at", new Date().toISOString())
    .order("available_at")
    .or(
      "started.is.null,started.lt." +
        new Date(Date.now() - 300000).toISOString(),
    )
    .limit(8);
  if (error) throw Error(error.message);
  for (const { listing } of data) {
    const response = await fetch(url + "/functions/v1/match", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + secret,
        apikey: secret,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ id: listing }),
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) console.error("Queue request", listing, response.status);
  }
}
do {
  try {
    await poll();
  } catch (e) {
    console.error("Queue poll failed", e.message);
  }
  if (process.argv.includes("--once")) break;
  await new Promise((ok) => setTimeout(ok, 30000));
} while (true);
