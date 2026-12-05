import {PGlite} from '@electric-sql/pglite';
import {vector} from '@electric-sql/pglite/vector';
import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const db=new PGlite({extensions:{vector}});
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
for(let i=0;i<9;i++)assert.equal((await db.query("select reserve_username_signup('test') as ok")).rows[0].ok,i<8);

const admin=crypto.randomUUID(),member=crypto.randomUUID();
await db.query('insert into auth.users values($1),($2)',[admin,member]);
await db.query('insert into admins values($1)',[admin]);
const listing=(await db.query("insert into listings(owner,kind,title,description,category,day,primary_colour,location) values($1,'lost','Fixture bag','zipper','Bags',current_date,'blue','library') returning id",[member])).rows[0].id;
await db.query("insert into reports(reporter,listing,reason) values($1,$2,'Review fixture')",[member,listing]);
await db.exec('set role authenticated');await db.query("select set_config('test.uid',$1,false)",[admin]);
const url='http://127.0.0.1:54999';
const server=await createServer({define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(url),'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('test')},server:{host:'127.0.0.1',port:0}});await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:JSON.parse(process.env.CHROMIUM_ARGS||'[]')});
try{const p=await browser.newPage();const exp=Math.floor(Date.now()/1000)+3600;
const jwt='eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({exp,sub:admin,role:'authenticated'})).toString('base64url')+'.test';
await p.addInitScript(({jwt,admin,exp})=>localStorage.setItem('sb-127-auth-token',JSON.stringify({access_token:jwt,refresh_token:'fixture',expires_at:exp,user:{id:admin}})),{jwt,admin,exp});
await p.route(url+'/**',async r=>{const path=new URL(r.request().url()).pathname.split('/').pop();let data;
if(path==='profiles')data={name:'Moderator'};
else if(path==='is_admin')data=(await db.query('select is_admin() as yes')).rows[0].yes;
else if(path==='reports')data=(await db.query('select * from reports')).rows;
else if(path==='moderate_report'){const v=r.request().postDataJSON();await db.query('select moderate_report($1,$2)',[v.report_id,v.decision]);data=null}
else data=[];
await r.fulfill({json:data})});
await p.goto(server.resolvedUrls.local[0]);await p.getByRole('button',{name:'Moderation',exact:true}).click();await p.getByText('Review fixture').waitFor();
p.on('dialog',d=>d.accept());await p.getByRole('button',{name:'Hide listing'}).click();await p.getByText(/Reviewed/).waitFor();
assert.equal((await db.query('select hidden from listings where id=$1',[listing])).rows[0].hidden,true);console.log('Isolated browser moderation passed using local Postgres and a test HTTP transport.')
}finally{await browser.close();await server.close();await db.close()}
