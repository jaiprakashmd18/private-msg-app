begin;
create table public.service_announcements (
 id uuid primary key, title text not null check(length(trim(title)) between 1 and 100),
 body text not null check(length(trim(body)) between 1 and 1200),
 created_at timestamptz not null default now(), expires_at timestamptz not null
);
alter table public.service_announcements enable row level security;
revoke all on public.service_announcements from public,anon,authenticated;
grant select on public.service_announcements to authenticated;
create policy "Members read current notices" on public.service_announcements for select to authenticated
using (private.is_active_user() and expires_at>now());
create table private.notice_email_batches (
 id uuid primary key default gen_random_uuid(), notice uuid not null references public.service_announcements on delete cascade,
 addresses text[] not null, accepted_at timestamptz, retry_at timestamptz not null default now()
);
create function public.publish_service_announcement(p_id uuid,p_title text,p_body text,p_expires timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_admin();
 if p_expires is null or p_expires<=now() or p_expires>now()+interval '90 days' then raise exception 'Choose an expiry within 90 days' using errcode='22023'; end if;
 insert into public.service_announcements values(p_id,btrim(p_title),btrim(p_body),now(),p_expires) on conflict do nothing;
 if not found then return; end if;
 insert into private.notice_email_batches(notice,addresses)
 select p_id,array_agg(email order by email) from (
 select a.email,(row_number() over(order by a.email)-1)/50 grp from public.profiles p
 join public.authorized_emails a on a.id=p.authorized_email_id
 join auth.users u on u.id=p.id and u.email_confirmed_at is not null
 where a.status='active' and lower(u.email)=a.email
 ) recipients group by grp;
end; $$;
create function public.claim_notice_email_batch() returns table(batch uuid,title text,body text,addresses text[])
language sql security definer set search_path='' as $$
 with picked as (select b.id from private.notice_email_batches b join public.service_announcements n on n.id=b.notice
 where b.accepted_at is null and b.retry_at<=now() and n.expires_at>now() order by b.retry_at,b.id limit 1 for update of b skip locked),
 leased as (update private.notice_email_batches b set retry_at=now()+interval '1 minute' from picked where b.id=picked.id returning b.*)
 select l.id,n.title,n.body,l.addresses from leased l join public.service_announcements n on n.id=l.notice;
$$;
create function public.finish_notice_email_batch(p_batch uuid) returns void language sql security definer set search_path='' as $$
 update private.notice_email_batches set accepted_at=now(),addresses='{}' where id=p_batch;
$$;
revoke all on function public.publish_service_announcement(uuid,text,text,timestamptz),public.claim_notice_email_batch(),public.finish_notice_email_batch(uuid) from public,anon,authenticated;
grant execute on function public.publish_service_announcement(uuid,text,text,timestamptz) to authenticated;
grant execute on function public.claim_notice_email_batch(),public.finish_notice_email_batch(uuid) to service_role;
commit;
