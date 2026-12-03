begin;

create function private.require_plus_owner()
returns uuid language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_admin();
begin
  if not exists (
    select 1 from auth.users u
    where u.id = v_user and lower(u.email) = 'jaiprakashmdofficial@gmail.com'
      and u.email_confirmed_at is not null
  ) then
    raise exception 'Only the Loveline owner can manage free Plus access' using errcode = '42501';
  end if;
  return v_user;
end;
$$;
revoke execute on function private.require_plus_owner() from public, anon, authenticated;

create or replace function public.admin_set_plus(p_user_id uuid, p_on boolean, p_days integer default null)
returns public.subscriptions
language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_plus_owner();
  v_expiry timestamptz;
  v_result public.subscriptions;
begin
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'No such member' using errcode = 'P0002';
  end if;

  if p_on then
    v_expiry := case when p_days is not null then now() + make_interval(days => greatest(p_days, 1)) end;
    insert into private.plus_grants (user_id, expires_at) values (p_user_id, v_expiry)
    on conflict (user_id) do update set expires_at = excluded.expires_at;
  else
    delete from private.plus_grants where user_id = p_user_id;
  end if;

  perform private.write_audit(v_admin, case when p_on then 'admin.plus_granted' else 'admin.plus_revoked' end,
    'subscription', p_user_id::text, jsonb_build_object('days', p_days));
  v_result.user_id := p_user_id;
  v_result.plan := 'plus';
  v_result.status := case when p_on then 'active' else 'canceled' end;
  v_result.source := 'admin';
  v_result.current_period_end := v_expiry;
  v_result.cancel_at_period_end := false;
  return v_result;
end;
$$;

create or replace function public.admin_list_plus_grants()
returns setof uuid
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_plus_owner();
  return query select g.user_id from private.plus_grants g
    where g.expires_at is null or g.expires_at > now();
end;
$$;

create or replace function public.admin_create_plus_gift(p_days integer, p_redeem_days integer)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_admin uuid := private.require_plus_owner();
  v_code text := replace(gen_random_uuid()::text, '-', '');
begin
  if p_days is null or p_redeem_days is null or p_days not between 1 and 365 or p_redeem_days not between 1 and 90 then
    raise exception 'Choose valid gift and redemption durations' using errcode = '22023';
  end if;
  insert into private.plus_gifts values (sha256(convert_to(v_code, 'UTF8')), now() + make_interval(days => p_redeem_days), p_days);
  perform private.write_audit(v_admin, 'admin.plus_gift_created', 'subscription', null, jsonb_build_object('days', p_days));
  return v_code;
end;
$$;

commit;
