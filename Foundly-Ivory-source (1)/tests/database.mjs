// The local Postgres harness supplies only the platform schemas used by policies.
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const dir = mkdtempSync(join(tmpdir(), "foundly-postgres-"));
const db = new PGlite(dir, { extensions: { vector } });
await db.exec(`create schema auth;create schema extensions;create schema storage;
create role anon;create role authenticated;create role service_role bypassrls;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
grant usage on schema auth to authenticated;
create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(name text,bucket_id text);
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
create function storage.filename(text) returns text language sql as $$select split_part($1,'/',-1)$$;`);
await db.exec(
  readFileSync("supabase/migrations/202611280001_core.sql", "utf8"),
);
await db.exec(readFileSync("supabase/migrations/202611290001_username_limit.sql","utf8"));
await db.exec(readFileSync("supabase/migrations/202612050001_private_found_reports.sql","utf8"));
await db.exec(readFileSync("supabase/migrations/202612060001_notification_links.sql","utf8"));
for(let i=0;i<9;i++)assert.equal((await db.query("select reserve_username_signup('test') as ok")).rows[0].ok,i<8);
const users = [1, 2, 3].map((i) => "00000000-0000-4000-8000-00000000000" + i);
for (const id of users)
  await db.query("insert into auth.users values($1)", [id]);
async function login(i) {
  await db.exec("reset role;set role authenticated");
  await db.query("select set_config('test.uid',$1,false)", [users[i]]);
}
await login(0);
const {
  rows: [listing],
} = await db.query(
  "insert into listings(kind,title,description,category,day,primary_colour,location) values('lost','Blue bag','zipper','Bags',current_date,'blue','library') returning id",
);
await login(1);
assert.equal(
  (
    await db.query("update listings set title=$1 where id=$2 returning id", [
      "Changed",
      listing.id,
    ])
  ).rows.length,
  0,
);
await db.query(
  "insert into messages(listing,recipient,body) values($1,$2,$3)",
  [listing.id, users[0], "I found a bag"],
);
await db.query("insert into claims(listing,evidence) values($1,$2)", [
  listing.id,
  "Initials on zipper",
]);
await login(0);
assert.equal((await db.query("select * from notifications")).rows.length, 2);
await db.query(
  "insert into messages(listing,recipient,body) values($1,$2,$3)",
  [listing.id, users[1], "What initials?"],
);
assert.equal((await db.query("select count(*)::int as count from notifications n join messages m on m.id=n.message_id and m.listing=n.listing")).rows[0].count,1);
await db.exec("update claims set state='accepted'");
await login(2);
for (const table of ["messages", "claims", "notifications"])
  assert.equal((await db.query("select * from " + table)).rows.length, 0);
await assert.rejects(() => db.exec("insert into admins values(auth.uid())"));
await assert.rejects(() => db.exec("select reserve_call(100)"));
await login(1);
const {
  rows: [report],
} = await db.query(
  "insert into reports(subject,reason) values($1,'abusive account') returning id",
  [users[2]],
);
await assert.rejects(() =>
  db.query("select moderate_report($1,'suspend')", [report.id]),
);
await db.exec("reset role");
await db.query("insert into admins values($1)", [users[0]]);
await login(0);
await db.query("select moderate_report($1,'suspend')", [report.id]);
await login(2);
await assert.rejects(() =>
  db.query(
    "insert into messages(listing,recipient,body) values($1,$2,'spam')",
    [listing.id, users[0]],
  ),
);
await login(1);
const {
  rows: [other],
} = await db.query(
  "insert into listings(kind,title,description,category,day,primary_colour,location,ai_consent) values('found','Bag','canvas','Bags',current_date,'blue','library',true) returning id,revision",
);
await login(0);
const {
  rows: [anchor],
} = await db.query(
  "update listings set ai_consent=true where id=$1 returning id,revision",
  [listing.id],
);
await db.exec("reset role");
const values = JSON.stringify(Array(768).fill(1));
for (const row of [anchor, other])
  await db.query(
    "insert into ai_cache(listing,revision,component,model,version,embedding) values($1,$2,'embedding','test','v1',$3)",
    [row.id, row.revision, values],
  );
assert.deepEqual(
  (
    await db.query(
      "select id from neighbor_ids($1,'embedding','test','v1',768)",
      [anchor.id],
    )
  ).rows,
  [{ id: other.id }],
);
assert.deepEqual(
  (
    await db.query(
      "select id from neighbor_ids($1,'embedding','test','v2',768)",
      [anchor.id],
    )
  ).rows,
  [],
);
const leaseParams = [
  anchor.id,
  anchor.revision,
  "embedding",
  "test",
  "v1",
  users[0],
];
assert.equal(
  (
    await db.query(
      "select reserve_feature($1,$2,$3,$4,$5,$6) as ok",
      leaseParams,
    )
  ).rows[0].ok,
  true,
);
assert.equal(
  (
    await db.query(
      "select reserve_feature($1,$2,$3,$4,$5,$6) as ok",
      leaseParams,
    )
  ).rows[0].ok,
  false,
);
const args = [
  anchor.id,
  other.id,
  anchor.revision,
  other.revision,
  JSON.stringify({ notify: true, score: 0.95, coverage: 75 }),
];
for (let i = 0; i < 2; i++)
  await db.query("select persist_pair($1,$2,$3,$4,$5)", args);
assert.equal(
  (await db.query("select count(*)::int n from matches")).rows[0].n,
  2,
);
assert.equal(
  (
    await db.query(
      "select count(*)::int n from notifications where body like 'A potential%'",
    )
  ).rows[0].n,
  2,
);
await login(2);
assert.equal((await db.query("select id from listings where id=$1",[other.id])).rows.length,0);
await login(0);
assert.equal((await db.query("select id from listings where id=$1",[other.id])).rows.length,1);
await db.query("insert into messages(listing,recipient,body) values($1,$2,'Matched item question')",[other.id,users[1]]);
await login(1);
await db.query("insert into messages(listing,recipient,body) values($1,$2,'Matched item reply')",[other.id,users[0]]);
await login(0);
assert.equal((await db.query("select id from messages where listing=$1",[other.id])).rows.length,2);
await db.exec(
  "update listings set status='recovered';delete from listings where owner=auth.uid()",
);
assert.equal((await db.query("select * from claims")).rows.length, 0);
await db.exec("reset role");
assert.equal((await db.query("select * from matches")).rows.length, 0);
await db.query("select persist_pair($1,$2,$3,$4,$5)", args);
assert.equal((await db.query("select * from matches")).rows.length, 0);
await db.close();
const reopened = new PGlite(dir, { extensions: { vector } });
assert.equal(
  (await reopened.query("select title from listings where id=$1", [other.id]))
    .rows[0].title,
  "Bag",
);
await reopened.close();
rmSync(dir, { recursive: true, force: true });
console.log(
  "Database persistence, migration, access controls, moderation, messaging, queue leases, versioned vector search, match idempotency and stale-result checks passed.",
);
