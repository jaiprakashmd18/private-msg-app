begin;
create table private.razorpay_monthly_checkout (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  attempt uuid not null,
  expires_at timestamptz not null,
  checkout_url text,
  subscription_id text unique
);
revoke all on private.razorpay_monthly_checkout from public, anon, authenticated;

create function public.reserve_razorpay_monthly(p_user uuid, p_attempt uuid)
returns table (attempt uuid, expires_at timestamptz, checkout_url text, subscription_id text)
language plpgsql security definer set search_path = ''
as $$
begin
  return query
  with reservation as (
    insert into private.razorpay_monthly_checkout as c (user_id, attempt, expires_at)
    values (p_user, p_attempt, now() + interval '30 minutes')
    on conflict (user_id) do update set attempt = excluded.attempt,
      expires_at = excluded.expires_at, checkout_url = null, subscription_id = null
      where c.expires_at <= now() and c.subscription_id is null
    returning c.attempt, c.expires_at, c.checkout_url, c.subscription_id
  )
  select * from reservation;
  if not found then
    return query select c.attempt, c.expires_at, c.checkout_url, c.subscription_id
      from private.razorpay_monthly_checkout c where c.user_id = p_user;
  end if;
end;
$$;

create function public.finish_razorpay_monthly(
  p_user uuid, p_attempt uuid, p_subscription text, p_url text
) returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update private.razorpay_monthly_checkout
     set subscription_id = p_subscription, checkout_url = p_url
   where user_id = p_user and attempt = p_attempt and (subscription_id is null or subscription_id = p_subscription);
  return found;
end;
$$;

create function public.apply_razorpay_monthly(
  p_subscription text, p_user uuid, p_attempt uuid, p_status text,
  p_end timestamptz, p_ending boolean, p_terminal boolean
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_current public.subscriptions;
begin
  perform 1 from private.razorpay_monthly_checkout
    where user_id = p_user and attempt = p_attempt
      and (subscription_id = p_subscription or subscription_id is null)
    for update;
  if not found then return false; end if;

  select * into v_current from public.subscriptions where user_id = p_user for update;
  if (v_current.external_sub = p_subscription
      and (v_current.current_period_end is null or p_end >= v_current.current_period_end)) or (
      p_status = 'active' and p_end > now()
      and (v_current.user_id is null
        or v_current.status not in ('active', 'trialing')
        or v_current.current_period_end <= now())
    ) then
    perform public.server_apply_subscription(p_user, 'razorpay', p_status, p_end, null, p_subscription, p_ending);
  end if;

  if p_terminal then
    delete from private.razorpay_monthly_checkout where user_id = p_user and attempt = p_attempt;
  else
    update private.razorpay_monthly_checkout set subscription_id = p_subscription
      where user_id = p_user and attempt = p_attempt;
  end if;
  return true;
end;
$$;

revoke execute on function public.reserve_razorpay_monthly(uuid,uuid),
  public.finish_razorpay_monthly(uuid,uuid,text,text),
  public.apply_razorpay_monthly(text,uuid,uuid,text,timestamptz,boolean,boolean)
  from public, anon, authenticated;
grant execute on function public.reserve_razorpay_monthly(uuid,uuid),
  public.finish_razorpay_monthly(uuid,uuid,text,text),
  public.apply_razorpay_monthly(text,uuid,uuid,text,timestamptz,boolean,boolean)
  to service_role;
commit;
