create extension if not exists vector with schema extensions;
create table public.profiles(id uuid primary key references auth.users on delete cascade, name text not null default 'Community member' check(length(name) between 1 and 80));
create function public.new_profile() returns trigger language plpgsql security definer set search_path='' as $$begin insert into public.profiles(id) values(new.id); return new; end$$;
create trigger new_profile after insert on auth.users for each row execute function public.new_profile();
create table public.admins(id uuid primary key references public.profiles on delete cascade);
create function public.is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.admins where id=auth.uid())$$;
create table public.listings(
 id uuid primary key default gen_random_uuid(), owner uuid not null default auth.uid() references public.profiles on delete cascade,
 kind text not null check(kind in ('lost','found')),title text not null check(length(trim(title)) between 2 and 120),
 description text not null check(length(description)<=2000),category text not null check(category in ('Bags','Electronics','Keys','Clothing','Books','Accessories','Other')),
 subcategory text not null default '' check(length(subcategory)<=80),day date not null, approximate boolean not null default false,
 primary_colour text not null check(length(primary_colour)<=40),secondary_colour text not null default '' check(length(secondary_colour)<=40),
 location text not null check(length(trim(location)) between 1 and 120), status text not null default 'open' check(status in ('open','recovered')),
 hidden boolean not null default false, ai_consent boolean not null default false, created_at timestamptz not null default now(), revision uuid not null default gen_random_uuid()
);
create index candidate_filter on public.listings(kind,category,day) where status='open' and not hidden;
create table public.matches(source uuid references public.listings on delete cascade,target uuid references public.listings on delete cascade,result jsonb not null,primary key(source,target));
create table public.messages(id bigint generated always as identity primary key,listing uuid not null references public.listings on delete cascade,sender uuid not null default auth.uid() references public.profiles,recipient uuid not null references public.profiles,body text not null check(length(trim(body)) between 1 and 2000),created_at timestamptz default now(),check(sender<>recipient));
create index inbox on public.messages(recipient,created_at desc);
create table public.claims(id uuid primary key default gen_random_uuid(),listing uuid not null references public.listings on delete cascade,claimant uuid not null default auth.uid() references public.profiles,evidence text not null check(length(trim(evidence)) between 3 and 1000),state text not null default 'pending' check(state in ('pending','accepted','declined')),unique(listing,claimant));
create table public.notifications(id bigint generated always as identity primary key,recipient uuid not null references public.profiles on delete cascade,body text not null,created_at timestamptz default now());
create table public.reports(id uuid primary key default gen_random_uuid(),reporter uuid not null default auth.uid() references public.profiles,listing uuid references public.listings on delete cascade,subject uuid references public.profiles,reason text not null check(length(trim(reason)) between 3 and 1000),resolved boolean not null default false,check(num_nonnulls(listing,subject)=1));
create table public.ai_cache(listing uuid references public.listings on delete cascade,revision uuid,component text,model text,version text,attributes jsonb,embedding extensions.vector,primary key(listing,revision,component,model,version));
create table public.ai_usage(day date primary key,requests int not null);
create function public.reserve_call(maximum int) returns boolean language sql as $$with n as (insert into public.ai_usage values(current_date,1) on conflict(day) do update set requests=ai_usage.requests+1 where ai_usage.requests<maximum returning 1) select maximum>0 and exists(select from n)$$;
revoke all on function public.reserve_call(int) from public,anon,authenticated;
grant execute on function public.reserve_call(int) to service_role;
create table public.jobs(listing uuid primary key references public.listings on delete cascade, revision uuid not null, started timestamptz,available_at timestamptz not null default now());
create function public.revise() returns trigger language plpgsql as $$begin new.revision=gen_random_uuid();return new;end$$;
create trigger revise before update on public.listings for each row execute function public.revise();
create function public.enqueue() returns trigger language plpgsql security definer set search_path='' as $$begin
 delete from public.ai_cache where listing=new.id and revision<>new.revision;
 delete from public.matches where source=new.id or target=new.id;
 insert into public.jobs values(new.id,new.revision,null) on conflict(listing) do update set revision=excluded.revision,started=null,available_at=now();return new;end$$;
create trigger enqueue after insert or update on public.listings for each row execute function public.enqueue();
create function public.alert() returns trigger language plpgsql security definer set search_path='' as $$begin
 if TG_TABLE_NAME='messages' then insert into public.notifications(recipient,body) values(new.recipient,'You have a new message.');
 elsif TG_TABLE_NAME='claims' then insert into public.notifications(recipient,body) select owner,'A claim has been submitted.' from public.listings where id=new.listing;
 elsif (new.result->>'notify')::boolean and (TG_OP='INSERT' or not coalesce((old.result->>'notify')::boolean,false)) then insert into public.notifications(recipient,body) select owner,'A potential match is ready for review.' from public.listings where id=new.source;
 end if;return new;end$$;
create trigger alert_message after insert on public.messages for each row execute function public.alert();
create trigger alert_claim after insert on public.claims for each row execute function public.alert();
create trigger alert_match after insert or update on public.matches for each row execute function public.alert();
do $$declare t text;begin foreach t in array array['profiles','listings','admins','matches','messages','claims','notifications','reports','ai_cache','ai_usage','jobs'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;end$$;
grant select on public.profiles,public.listings,public.messages,public.claims,public.notifications,public.reports,public.matches to authenticated;
grant update(name) on public.profiles to authenticated;
grant insert(kind,title,description,category,subcategory,day,approximate,primary_colour,secondary_colour,location,ai_consent),update(kind,title,description,category,subcategory,day,approximate,primary_colour,secondary_colour,location,status,ai_consent),delete on public.listings to authenticated;
grant insert(listing,recipient,body) on public.messages to authenticated;
grant insert(listing,evidence),update(state) on public.claims to authenticated;
grant insert(listing,subject,reason),update(resolved) on public.reports to authenticated;
create policy profiles_read on public.profiles for select to authenticated using(true);
create policy profiles_self on public.profiles for update using(id=auth.uid());
create policy listings_read on public.listings for select using(not hidden or owner=auth.uid() or public.is_admin());
create policy listings_create on public.listings for insert with check(owner=auth.uid());
create policy listings_edit on public.listings for update using(owner=auth.uid() and not hidden);
create policy listings_remove on public.listings for delete using(owner=auth.uid() or public.is_admin());
create policy matches_read on public.matches for select using(exists(select from public.listings where id=source and owner=auth.uid()));
create policy message_read on public.messages for select using(auth.uid() in(sender,recipient));
create policy message_write on public.messages for insert with check(sender=auth.uid() and exists(select from public.listings where id=listing and not hidden and (owner=recipient or (owner=sender and exists(select from public.messages m where m.listing=messages.listing and m.sender=messages.recipient and m.recipient=auth.uid())))));
create policy claims_read on public.claims for select using(claimant=auth.uid() or exists(select from public.listings where id=listing and owner=auth.uid()));
create policy claims_create on public.claims for insert with check(claimant=auth.uid() and exists(select from public.listings where id=listing and owner<>auth.uid() and status='open' and not hidden));
create policy claims_review on public.claims for update using(exists(select from public.listings where id=listing and owner=auth.uid()));
create policy notices_read on public.notifications for select using(recipient=auth.uid());
create policy report_add on public.reports for insert with check(reporter=auth.uid());
create policy report_read on public.reports for select using(public.is_admin() or reporter=auth.uid());
create policy report_review on public.reports for update using(public.is_admin());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('photos','photos',false,3145728,array['image/jpeg','image/png','image/webp']);
create policy photo_read on storage.objects for select to authenticated using(bucket_id='photos' and exists(select from public.listings where id::text=(storage.foldername(name))[2] and owner::text=(storage.foldername(name))[1]));
create policy photo_insert on storage.objects for insert to authenticated with check(bucket_id='photos' and exists(select from public.listings where id::text=(storage.foldername(name))[2] and owner=auth.uid() and owner::text=(storage.foldername(name))[1]) and storage.filename(name) in ('1.webp','2.webp','3.webp'));
create policy photo_remove on storage.objects for delete to authenticated using(bucket_id='photos' and (storage.foldername(name))[1]=auth.uid()::text);
create function public.persist_pair(a uuid,b uuid,ar uuid,br uuid,payload jsonb) returns void language plpgsql set search_path=public as $$begin
 perform id from listings where id in (a,b) order by id for share;
 if exists(select from listings where id=a and revision=ar and not hidden and status='open') and exists(select from listings where id=b and revision=br and not hidden and status='open') then
 insert into matches values(a,b,payload),(b,a,payload) on conflict(source,target) do update set result=excluded.result;
 end if;end$$;
revoke all on function public.persist_pair(uuid,uuid,uuid,uuid,jsonb) from public,authenticated,anon;
grant execute on function public.persist_pair(uuid,uuid,uuid,uuid,jsonb) to service_role;
create index cache_vector_768 on public.ai_cache using hnsw ((embedding::extensions.vector(768)) extensions.vector_cosine_ops) where extensions.vector_dims(embedding)=768;
create index cache_vector_384 on public.ai_cache using hnsw ((embedding::extensions.vector(384)) extensions.vector_cosine_ops) where extensions.vector_dims(embedding)=384;
create function public.neighbor_ids(source_id uuid, component_id text,model_id text,version_id text,dims int)
returns table(id uuid) language plpgsql stable set search_path=public,extensions as $$begin
 if dims not in (384,768) then return;end if;
 return query execute format('select l.id from ai_cache a join listings l on l.id=a.listing and l.revision=a.revision join listings s on s.id=$1 join ai_cache anchor on anchor.listing=s.id and anchor.revision=s.revision and anchor.component=$2 and anchor.model=$3 and anchor.version=$4 where a.component=$2 and a.model=$3 and a.version=$4 and vector_dims(a.embedding)=%1$s and vector_dims(anchor.embedding)=%1$s and l.kind<>s.kind and l.owner<>s.owner and l.status=''open'' and not l.hidden and l.ai_consent and s.ai_consent and (l.category=s.category or l.category=''Other'' or s.category=''Other'') and (l.approximate or s.approximate or abs(l.day-s.day)<=90) order by a.embedding::vector(%1$s) <=> anchor.embedding::vector(%1$s) limit 8',dims) using source_id,component_id,model_id,version_id;
 end$$;
revoke all on function public.neighbor_ids(uuid,text,text,text,int) from public,anon,authenticated;
grant execute on function public.neighbor_ids(uuid,text,text,text,int) to service_role;
-- Serialize per-account writes so concurrent submissions respect the same limit.
create function public.limit_writes() returns trigger language plpgsql set search_path=public as $$
declare n int; begin
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 if TG_TABLE_NAME='messages' then select count(*) into n from public.messages where sender=auth.uid() and created_at>now()-interval '1 minute'; if n>=12 then raise exception 'Please wait before sending more messages';end if;
 elsif TG_TABLE_NAME='listings' then select count(*) into n from public.listings where owner=auth.uid() and created_at>now()-interval '1 hour';if n>=20 then raise exception 'Hourly listing limit reached';end if;
 end if;return new;end$$;
create trigger limits before insert on public.messages for each row execute function public.limit_writes();
create trigger limits before insert on public.listings for each row execute function public.limit_writes();
-- A model configuration change can safely queue new pairs using fresh revisions.
create function public.regenerate_listing(p_id uuid) returns void language sql as $$
 update public.listings set status=status where id=p_id and status='open' and not hidden
$$;
revoke all on function public.regenerate_listing(uuid) from public,anon,authenticated;
grant execute on function public.regenerate_listing(uuid) to service_role;
create table public.suspensions(subject uuid primary key references public.profiles on delete cascade,reason text not null,created_at timestamptz default now());
alter table public.suspensions enable row level security;
revoke all on public.suspensions from public,anon,authenticated;
create function public.is_active_member() returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select from public.suspensions where subject=auth.uid())
$$;
create function public.moderate_report(report_id uuid,decision text) returns void language plpgsql security definer set search_path='' as $$
declare r public.reports;begin
 if not public.is_admin() then raise exception 'Admin access required';end if;
 select * into strict r from public.reports where id=report_id for update;
 if decision='hide' and r.listing is not null then update public.listings set hidden=true where id=r.listing;
 elsif decision='suspend' and r.subject is not null then
 if exists(select from public.admins where id=r.subject) then raise exception 'Admin review required';end if;
 insert into public.suspensions(subject,reason) values(r.subject,r.reason) on conflict do nothing;
 update public.listings set hidden=true where owner=r.subject;
 elsif decision<>'dismiss' then raise exception 'Invalid moderation action';end if;
 update public.reports set resolved=true where id=r.id;end$$;
revoke all on function public.moderate_report(uuid,text) from public,anon;
grant execute on function public.moderate_report(uuid,text) to authenticated;
do $$declare t text;begin foreach t in array array['listings','claims','messages','reports'] loop
 execute format('create policy active_member_insert on public.%I as restrictive for insert to authenticated with check(public.is_active_member())',t);
 end loop;end$$;
create policy active_photo_upload on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'photos' or public.is_active_member());
create table public.feature_leases(
 listing uuid references public.listings on delete cascade,revision uuid,component text,model text,version text,
 token uuid not null,expires_at timestamptz not null,primary key(listing,revision,component,model,version)
);
alter table public.feature_leases enable row level security;
revoke all on public.feature_leases from public,authenticated,anon;
create function public.reserve_feature(p_listing uuid,p_revision uuid,p_component text,p_model text,p_version text,p_token uuid)
returns boolean language sql set search_path=public as $$
 with acquired as (
 insert into feature_leases values(p_listing,p_revision,p_component,p_model,p_version,p_token,now()+interval '2 minutes')
 on conflict(listing,revision,component,model,version) do update set token=excluded.token,expires_at=excluded.expires_at where feature_leases.expires_at<now() returning 1)
 select exists(select from acquired)
$$;
revoke all on function public.reserve_feature(uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_feature(uuid,uuid,text,text,text,uuid) to service_role;
grant all on public.jobs,public.matches,public.ai_cache,public.ai_usage,public.feature_leases to service_role;
