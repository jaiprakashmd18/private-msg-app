begin;
create table private.call_rings(
 sender uuid primary key references auth.users on delete cascade,
 recipient uuid not null references auth.users on delete cascade,
 chat uuid not null references public.conversations on delete cascade,
 id uuid not null, mode text not null, started timestamptz not null default now(),
 ringing boolean not null default true, notified boolean not null default false
);
create index call_rings_recipient on private.call_rings(recipient) where ringing;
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
    insert into private.call_rings as r(sender,recipient,chat,id,mode)
    values(caller,v_recipient,p_chat,p_call,p_event)
    on conflict(sender) do update set recipient=excluded.recipient,chat=excluded.chat,
      id=excluded.id,mode=excluded.mode,started=now(),ringing=true,notified=false
      where r.started < now()-interval '10 seconds';
    if not found then raise exception 'Please wait before calling again'; end if;
  elsif p_event in ('end','ready') then
    update private.call_rings set ringing=false where id=p_call and chat=p_chat
      and ((sender=caller and call_rings.recipient=v_recipient) or
           (sender=v_recipient and call_rings.recipient=caller));
  end if;
  perform realtime.send(jsonb_build_object('chat',p_chat,'id',p_call,'sender',caller,
    'event',p_event,'data',p_data), 'signal', 'calls:' || v_recipient::text, true);
end;
$$;

create function public.incoming_call_ring() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'chat',r.chat,'sender',r.sender,'event',r.mode,'data','')
 from private.call_rings r where r.recipient=auth.uid() and r.ringing and r.started>now()-interval '60 seconds'
 and private.is_active_user() and private.user_is_active(r.sender) and private.is_conversation_member(r.chat)
 order by r.started desc limit 1;
$$;
create function public.server_call_targets(p_sender uuid,p_call uuid)
returns table(endpoint text,p256dh text,auth text,conversation_id uuid,mode text)
language sql security definer set search_path='' as $$
 with ring as (
 update private.call_rings r set notified=true where r.sender=p_sender and r.id=p_call
 and r.ringing and not r.notified and r.started>now()-interval '60 seconds'
 and private.user_is_active(r.sender) and private.user_is_active(r.recipient)
 returning r.recipient,r.chat,r.mode
 )
 select s.endpoint,s.p256dh,s.auth,r.chat,r.mode from ring r
 join public.push_subscriptions s on s.user_id=r.recipient;
$$;
revoke all on function public.incoming_call_ring(),public.server_call_targets(uuid,uuid) from public,anon,authenticated;
grant execute on function public.incoming_call_ring() to authenticated;
grant execute on function public.server_call_targets(uuid,uuid) to service_role;
commit;
