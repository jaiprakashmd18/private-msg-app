begin;

create or replace function public.before_user_created_hook(event jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := private.normalize_email(event -> 'user' ->> 'email');
begin
  if v_email is null or char_length(v_email) > 254
    or not private.is_allowed_signup(event -> 'user' -> 'app_metadata',
      (event -> 'user' ->> 'is_anonymous')::boolean)
    or exists (select 1 from public.authorized_emails where email = v_email and status <> 'active')
  then
    return jsonb_build_object('error', jsonb_build_object('http_code', 403,
      'message', 'This account does not currently have access to this app.'));
  end if;
  return '{}'::jsonb;
end;
$$;

create or replace function private.enforce_allowlist_on_signup()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := private.normalize_email(new.email);
begin
  if v_email is null or char_length(v_email) > 254
    or not private.is_allowed_signup(new.raw_app_meta_data, new.is_anonymous)
  then
    raise exception 'This account is not authorized' using errcode = '42501';
  end if;

  insert into public.authorized_emails (email, role, status)
  values (v_email, 'member', 'active') on conflict (email) do nothing;

  perform 1 from public.authorized_emails where email = v_email and status = 'active' for share;
  if not found then
    raise exception 'This account is not authorized' using errcode = '42501';
  end if;

  -- Preserve the admin-created temporary password flow.
  delete from private.password_account_grants where email = v_email and expires_at > now();
  return new;
end;
$$;

create table private.invite_email_attempts (
  sender uuid not null references public.profiles(id) on delete cascade,
  email text not null,
  attempted_at timestamptz not null default now(),
  primary key (sender, email)
);
create index on private.invite_email_attempts (email, attempted_at);
revoke all on private.invite_email_attempts from public, anon, authenticated;

create function public.reserve_invite_email(p_email text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare
  v_sender uuid := private.require_active_user();
  v_email text := private.normalize_email(p_email);
begin
  perform pg_advisory_xact_lock(hashtextextended('invite-email:' || v_sender::text, 0));
  if not exists (select 1 from public.invitations where inviter_id = v_sender and email = v_email) then
    return false;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('invite-recipient:' || v_email, 0));
  if exists (select 1 from private.invite_email_attempts
    where email = v_email and attempted_at >= now() - interval '1 day') then
    return false;
  end if;
  delete from private.invite_email_attempts where sender = v_sender and attempted_at < now() - interval '1 day';
  if (select count(*) from private.invite_email_attempts where sender = v_sender) >= 5 then
    return false;
  end if;

  insert into private.invite_email_attempts (sender, email) values (v_sender, v_email)
  on conflict do nothing;
  return found;
end;
$$;
revoke execute on function public.reserve_invite_email(text) from public, anon;
grant execute on function public.reserve_invite_email(text) to authenticated;
commit;
