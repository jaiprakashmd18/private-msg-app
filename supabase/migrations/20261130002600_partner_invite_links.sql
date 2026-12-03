begin;

create function public.accept_partner_invite(p_invite uuid)
returns table (chat_id uuid, request_status text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_active_user();
  v_inviter uuid;
begin
  select i.inviter_id into v_inviter
  from public.invitations i
  join auth.users u on u.id = v_user and u.email_confirmed_at is not null
    and lower(u.email) = i.email
  where i.id = p_invite
    and i.inviter_id <> v_user and private.user_is_active(i.inviter_id);

  if v_inviter is null then
    raise exception 'This invitation is unavailable. Sign in with the invited email or ask for a new link.'
      using errcode = '42501';
  end if;

  insert into private.synced_chat_contacts (user_id, contact_id)
  values (v_user, v_inviter)
  on conflict do nothing;

  return query select * from public.request_direct_chat(v_inviter);
end;
$$;
revoke execute on function public.accept_partner_invite(uuid) from public, anon;
grant execute on function public.accept_partner_invite(uuid) to authenticated;
commit;
