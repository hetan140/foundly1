create table public.username_signup_limits (bucket text primary key, started timestamptz not null, attempts integer not null);
alter table public.username_signup_limits enable row level security;
revoke all on public.username_signup_limits from public,anon,authenticated;
create function public.reserve_username_signup(bucket_key text) returns boolean language sql security definer set search_path='' as $$
 with reservation as (
 insert into public.username_signup_limits values(bucket_key,now(),1)
 on conflict(bucket) do update set attempts=case when username_signup_limits.started<now()-interval '1 hour' then 1 else username_signup_limits.attempts+1 end,
 started=case when username_signup_limits.started<now()-interval '1 hour' then now() else username_signup_limits.started end
 where username_signup_limits.started<now()-interval '1 hour' or username_signup_limits.attempts<8 returning 1)
 select exists(select from reservation)
$$;
revoke all on function public.reserve_username_signup(text) from public,anon,authenticated;
grant execute on function public.reserve_username_signup(text) to service_role;
