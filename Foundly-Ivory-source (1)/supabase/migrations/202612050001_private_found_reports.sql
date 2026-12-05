create or replace function public.can_review_found(report_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.matches m join public.listings l on l.id=m.source
 where m.target=report_id and l.owner=auth.uid() and not l.hidden)
 or exists(select 1 from public.messages where listing=report_id and auth.uid() in(sender,recipient));
$$;
revoke all on function public.can_review_found(uuid) from public;
grant execute on function public.can_review_found(uuid) to authenticated;
alter policy listings_read on public.listings to authenticated using (
 owner=auth.uid() or public.is_admin() or (not hidden and (kind='lost' or public.can_review_found(id)))
);
