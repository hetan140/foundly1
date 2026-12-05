alter table public.notifications
  add column listing uuid references public.listings on delete set null,
  add column message_id bigint references public.messages on delete set null;

create or replace function public.alert() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if TG_TABLE_NAME='messages' then
    insert into public.notifications(recipient,body,listing,message_id)
    values(new.recipient,'You have a new message.',new.listing,new.id);
  elsif TG_TABLE_NAME='claims' then
    insert into public.notifications(recipient,body,listing)
    select owner,'A claim has been submitted.',id from public.listings where id=new.listing;
  elsif (new.result->>'notify')::boolean and (TG_OP='INSERT' or not coalesce((old.result->>'notify')::boolean,false)) then
    insert into public.notifications(recipient,body,listing)
    select owner,'A potential match is ready for review.',id from public.listings where id=new.source;
  end if;
  return new;
end $$;

-- Earlier alerts and their messages used the same transaction timestamp.
with resolved as (
  select n.id,min(m.id) as message_id
  from public.notifications n join public.messages m
    on m.recipient=n.recipient and m.created_at=n.created_at
  where n.body='You have a new message.' group by n.id having count(*)=1
)
update public.notifications n set message_id=m.id,listing=m.listing
from resolved r join public.messages m on m.id=r.message_id where n.id=r.id;
