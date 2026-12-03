begin;

create table private.reply_coach_usage (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  month_start date not null,
  requests integer not null check (requests between 1 and 50)
);
revoke all on private.reply_coach_usage from public, anon, authenticated;

create function public.use_reply_coach()
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_active_user();
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
  v_requests integer;
begin
  if not private.is_plus(v_user) then
    raise exception 'An active Loveline Plus subscription is required' using errcode = '42501';
  end if;

  insert into private.reply_coach_usage as usage (user_id, month_start, requests)
  values (v_user, v_month, 1)
  on conflict (user_id) do update
    set requests = case when usage.month_start = v_month then usage.requests + 1 else 1 end,
        month_start = v_month
    where usage.month_start <> v_month or usage.requests < 50
  returning requests into v_requests;

  if not found then
    raise exception 'You reached the monthly reply coach limit' using errcode = 'PT429';
  end if;
  return 50 - v_requests;
end;
$$;
revoke execute on function public.use_reply_coach() from public, anon;
grant execute on function public.use_reply_coach() to authenticated;

commit;
