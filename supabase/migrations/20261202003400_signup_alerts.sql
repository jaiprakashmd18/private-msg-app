begin;

create table private.signup_alerts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  retry_at timestamptz not null default now()
);

create function private.queue_signup_alert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into private.signup_alerts(user_id,email) values(new.id,new.email);
  return new;
end;
$$;
revoke all on function private.queue_signup_alert() from public,anon,authenticated;
create trigger queue_loveline_signup_alert after insert on auth.users
for each row when (new.email is not null) execute function private.queue_signup_alert();

create function public.claim_signup_alert(p_user uuid default null)
returns table(user_id uuid,email text) language sql security definer set search_path='' as $$
  with picked as (
    select a.user_id from private.signup_alerts a
    where a.retry_at <= now() and (p_user is null or a.user_id=p_user)
    order by a.retry_at,a.user_id limit 1 for update skip locked
  )
  update private.signup_alerts a set retry_at=now()+interval '2 minutes'
  from picked where a.user_id=picked.user_id returning a.user_id,a.email;
$$;
create function public.finish_signup_alert(p_user uuid) returns void
language sql security definer set search_path='' as $$
  delete from private.signup_alerts where user_id=p_user;
$$;
revoke all on function public.claim_signup_alert(uuid), public.finish_signup_alert(uuid) from public,anon,authenticated;
grant execute on function public.claim_signup_alert(uuid), public.finish_signup_alert(uuid) to service_role;
commit;
