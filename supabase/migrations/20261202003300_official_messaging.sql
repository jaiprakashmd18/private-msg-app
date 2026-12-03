begin;
create or replace function private.is_official_sender() returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users where id=auth.uid() and email_confirmed_at is not null
   and lower(email)='jaiprakashmdofficial@gmail.com');
$$;
revoke all on function private.is_official_sender() from public,anon,authenticated;

create or replace function public.list_directory()
returns table (id uuid, display_name text, email text, avatar_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_active_user();
begin
  return query
    select p.id, p.display_name, p.email, p.avatar_path
    from public.profiles p
    join public.authorized_emails a on a.id = p.authorized_email_id
    where p.id <> v_uid and a.status = 'active'
      and (private.is_official_sender() or private.is_synced_chat_contact(v_uid,p.id))
    order by lower(nullif(p.display_name, '')) nulls last, p.email;
end;
$$;

create or replace function public.request_direct_chat(p_other uuid)
returns table (chat_id uuid, request_status text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := private.require_active_user();
  v_key text;
  v_chat uuid;
  v_request public.direct_message_requests;
begin
  if p_other is null or p_other = v_user then
    raise exception 'Choose another person to message' using errcode = '22023';
  end if;
  if not private.user_is_active(p_other) then
    raise exception 'That person does not have access to this app' using errcode = '42501';
  end if;
  v_key := least(v_user::text, p_other::text) || ':' || greatest(v_user::text, p_other::text);
  select c.id into v_chat from public.conversations c where c.direct_key = v_key;
  if v_chat is not null and private.is_conversation_member(v_chat) then
    return query select v_chat, 'accepted'::text;
    return;
  end if;

  if private.is_official_sender() then
    insert into public.conversations(kind,direct_key,created_by) values ('direct',v_key,v_user)
      on conflict (direct_key) do nothing;
    select c.id into strict v_chat from public.conversations c where c.direct_key=v_key;
    insert into public.conversation_members(conversation_id,user_id)
      values (v_chat,v_user),(v_chat,p_other) on conflict do nothing;
    update public.direct_message_requests set status='accepted', conversation_id=v_chat where pair_key=v_key;
    return query select v_chat,'accepted'::text;
    return;
  end if;
  if not private.is_synced_chat_contact(v_user, p_other) then
    raise exception 'Sync this person from your contacts to send a request' using errcode = '42501';
  end if;

  insert into public.direct_message_requests (pair_key, sender_id, recipient_id)
  values (v_key, v_user, p_other) on conflict (pair_key) do nothing;

  select * into v_request from public.direct_message_requests where pair_key = v_key;
  return query select v_request.conversation_id,
    case when v_request.status = 'pending' and v_request.recipient_id = v_user then 'incoming' else v_request.status end;
end;
$$;

create or replace function public.publish_service_announcement(p_id uuid,p_title text,p_body text,p_expires timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform private.require_admin();
 if not private.is_official_sender() then raise exception 'Official owner required' using errcode='42501'; end if;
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
commit;
