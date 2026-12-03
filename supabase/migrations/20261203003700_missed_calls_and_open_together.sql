begin;
create table private.unanswered_calls (
 chat uuid not null references public.conversations on delete cascade, id uuid not null,
 caller uuid not null references auth.users on delete cascade, recipient uuid not null references auth.users on delete cascade,
 mode text not null check(mode in ('voice','video')), started timestamptz not null default now(),
 due_at timestamptz not null default now()+interval '60 seconds', primary key(chat,id)
);
create function public.collect_missed_calls(p_chat uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 perform private.require_active_user();
 if not private.is_conversation_member(p_chat) then raise exception 'Membership required' using errcode='42501'; end if;
 with due as (delete from private.unanswered_calls where chat=p_chat and due_at<=now() returning *)
 insert into public.messages(conversation_id,client_id,sender_id,body,created_at,system_event)
 select chat,gen_random_uuid(),null,'',started,jsonb_build_object('type','missed_call','mode',mode,'caller',caller,'recipient',recipient) from due;
 get diagnostics n=row_count;
 return n;
end;
$$;
create or replace function public.signal_direct_call(p_chat uuid, p_call uuid, p_event text, p_data text default '')
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := private.require_active_user();
  v_recipient uuid;
begin
  select m.user_id into v_recipient from public.conversation_members m
    join public.conversations c on c.id = m.conversation_id
    where c.id = p_chat and c.kind = 'direct' and m.user_id <> caller and m.left_at is null
      and private.is_conversation_member(c.id) and private.user_is_active(m.user_id);
  if v_recipient is null then raise exception 'Active direct chat required' using errcode = '42501'; end if;
  if p_call is null or p_data is null or p_event is null or p_event not in ('voice','video','ready','offer','answer','end')
    or octet_length(p_data) > 65536 or (p_event not in ('offer','answer') and p_data <> '') then
    raise exception 'Invalid call signal' using errcode = '22023';
  end if;
  if p_event in ('voice','video') then
    if private.is_official_inbox_reply(p_chat,caller) then raise exception 'Official updates are one-way' using errcode='42501'; end if;
    insert into private.call_rings as r(sender,recipient,chat,id,mode)
    values(caller,v_recipient,p_chat,p_call,p_event)
    on conflict(sender) do update set recipient=excluded.recipient,chat=excluded.chat,
      id=excluded.id,mode=excluded.mode,started=now(),ringing=true,notified=false
      where r.started < now()-interval '10 seconds';
    if not found then raise exception 'Please wait before calling again'; end if;
    insert into private.unanswered_calls(chat,id,caller,recipient,mode) values(p_chat,p_call,caller,v_recipient,p_event);
  elsif p_event in ('end','ready') then
    if p_event='ready' then
      delete from private.unanswered_calls u where u.chat=p_chat and u.id=p_call and u.caller=v_recipient;
    else
      update private.unanswered_calls u set due_at=now() where u.chat=p_chat and u.id=p_call
        and v_recipient in (u.caller,u.recipient);
      perform public.collect_missed_calls(p_chat);
    end if;
    update private.call_rings set ringing=false where id=p_call and chat=p_chat
      and ((sender=caller and call_rings.recipient=v_recipient) or
           (sender=v_recipient and call_rings.recipient=caller));
  end if;
  perform realtime.send(jsonb_build_object('chat',p_chat,'id',p_call,'sender',caller,
    'event',p_event,'data',p_data), 'signal', 'calls:' || v_recipient::text, true);
end;
$$;


-- No client may read these images directly. The RPC releases only the owner's card until both exist.
create table private.together_cards (
 chat uuid not null references public.conversations on delete cascade,
 day date not null, author uuid not null references auth.users on delete cascade,
 caption text not null check(length(caption) between 1 and 300), photo bytea not null,
 primary key(chat,day,author)
);
create function public.together_cards(p_chat uuid,p_day date)
returns table(mine boolean,caption text,photo text)
language plpgsql stable security definer set search_path='' as $$
declare me uuid := private.require_couple_upgrade(p_chat);
begin
 return query with cards as (
   select c.*,count(*) over () as total from private.together_cards c where c.chat=p_chat and c.day=p_day
 ) select c.author=me,case when c.total=2 then c.caption end,
   case when c.total=2 then replace(encode(c.photo,'base64'),E'\n','') end
 from cards c order by c.author=me desc;
end;
$$;
create function public.submit_together_card(p_chat uuid,p_day date,p_caption text,p_photo text)
returns void language plpgsql security definer set search_path='' as $$
declare me uuid := private.require_couple_upgrade(p_chat); img bytea;
begin
 if private.is_official_inbox_reply(p_chat,me) then raise exception 'Official updates are one-way' using errcode='42501'; end if;
 if p_day is null or (p_day <> (now() at time zone 'UTC')::date and not exists(select 1 from private.together_cards where chat=p_chat and day=p_day)) then raise exception 'Open today’s card again'; end if;
 if p_photo is null or length(p_photo)>350000 or nullif(trim(p_caption),'') is null then raise exception 'Choose a photo and a line'; end if;
 img:=decode(p_photo,'base64');
 if substring(img from 1 for 3)<>decode('ffd8ff','hex') then raise exception 'Choose a JPEG photo'; end if;
 insert into private.together_cards values(p_chat,p_day,me,trim(p_caption),img) on conflict do nothing;
end;
$$;
revoke all on function public.collect_missed_calls(uuid),public.together_cards(uuid,date),public.submit_together_card(uuid,date,text,text) from public,anon;
grant execute on function public.collect_missed_calls(uuid),public.together_cards(uuid,date),public.submit_together_card(uuid,date,text,text) to authenticated;
commit;
