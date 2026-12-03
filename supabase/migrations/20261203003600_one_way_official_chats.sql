begin;

create or replace function private.is_official_inbox_reply(p_chat uuid,p_sender uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.conversations c
    join public.conversation_members m on m.conversation_id=c.id
    join auth.users u on u.id=m.user_id
    where c.id=p_chat and c.kind='direct' and m.left_at is null and m.user_id<>p_sender
      and lower(u.email)='jaiprakashmdofficial@gmail.com' and u.email_confirmed_at is not null
  );
$$;

create or replace function private.enforce_official_chat_sender()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if private.is_official_inbox_reply(new.conversation_id,new.sender_id) then
    raise exception 'Only the verified Loveline owner can post in this chat' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function private.is_official_inbox_reply(uuid,uuid), private.enforce_official_chat_sender()
  from public,anon,authenticated;
create trigger official_message_sender before insert on public.messages
for each row when (new.sender_id is not null) execute function private.enforce_official_chat_sender();
create trigger official_scheduled_sender before insert on public.scheduled_messages
for each row execute function private.enforce_official_chat_sender();

-- Apply current eligibility to older notes when they come due.
create or replace function private.deliver_due_scheduled(p_user uuid default null)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note public.scheduled_messages;
  v_msg  public.messages;
  v_ids  uuid[] := '{}';
begin
  for v_note in
    select s.* from public.scheduled_messages s
    where s.delivered_at is null and s.canceled_at is null and s.send_at <= now()
      and (p_user is null or exists (
        select 1 from public.conversation_members m
        where m.conversation_id = s.conversation_id and m.user_id = p_user and m.left_at is null
      ))
    order by s.send_at
    limit 200
    for update skip locked
  loop
    -- Only if the author and the others still have access.
    if private.is_official_inbox_reply(v_note.conversation_id,v_note.sender_id)
       or not private.user_is_active(v_note.sender_id)
       or not exists (
         select 1 from public.conversation_members m
         where m.conversation_id = v_note.conversation_id and m.user_id = v_note.sender_id and m.left_at is null
       )
       or exists (
         select 1 from public.conversation_members m
         join public.conversations c on c.id = m.conversation_id and c.kind = 'direct'
         where m.conversation_id = v_note.conversation_id and m.user_id <> v_note.sender_id
           and not private.user_is_active(m.user_id)
       ) then
      update public.scheduled_messages set canceled_at = now() where id = v_note.id;
      continue;
    end if;

    insert into public.messages (conversation_id, sender_id, client_id, body, was_scheduled)
    values (v_note.conversation_id, v_note.sender_id, v_note.id, v_note.body, true)
    on conflict on constraint messages_sender_client_unique do nothing
    returning * into v_msg;
    if v_msg.id is null then
      select * into v_msg from public.messages where sender_id = v_note.sender_id and client_id = v_note.id;
    else
      update public.conversations set last_message_at = v_msg.created_at where id = v_note.conversation_id;
      update public.conversation_members
        set last_read_at = greatest(coalesce(last_read_at, '-infinity'::timestamptz), v_msg.created_at),
            last_delivered_at = greatest(coalesce(last_delivered_at, '-infinity'::timestamptz), v_msg.created_at)
        where conversation_id = v_note.conversation_id and user_id = v_note.sender_id;
      v_ids := v_ids || v_msg.id;
    end if;
    update public.scheduled_messages
      set delivered_at = now(), delivered_message_id = v_msg.id
      where id = v_note.id;
  end loop;
  return v_ids;
end;
$$;
commit;
