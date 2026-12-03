begin;

create table if not exists private.partner_choices (
  member uuid primary key references auth.users(id) on delete cascade,
  chat uuid not null references public.conversations(id) on delete cascade
);
create table if not exists private.couple_picks (
  chat uuid references public.conversations(id) on delete cascade,
  week date, member uuid references auth.users(id) on delete cascade,
  choice text not null, plan uuid, primary key(chat, week, member)
);
create table if not exists private.couple_surprises (
  chat uuid references public.conversations(id) on delete cascade,
  member uuid references auth.users(id) on delete cascade,
  hint text not null, detail text not null, reveal timestamptz not null,
  primary key(chat,member)
);
create table if not exists private.monthly_highlights (
  chat uuid references public.conversations(id) on delete cascade,
  month date, member uuid references auth.users(id) on delete cascade,
  highlight text not null, primary key(chat,month,member)
);

create table if not exists private.weekly_workouts (
  chat uuid references public.conversations(id) on delete cascade,
  day date, member uuid references auth.users(id) on delete cascade, primary key(chat,day,member)
);

create table if not exists private.protected_streak_days (
  chat uuid references public.conversations(id) on delete cascade,
  day date not null, month date not null, primary key(chat,month)
);

create or replace function public.couple_activities(p_chat uuid, p_month date,
  p_action text default 'read', p_text text default '', p_hint text default '', p_when timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := private.require_couple_upgrade(p_chat);
  w date := date_trunc('week', now() at time zone 'UTC')::date;
  mine text; theirs text; booked uuid; new_plan public.date_plans;
begin
  if p_month is null or extract(day from p_month) <> 1 then raise exception 'Choose a month'; end if;
  if p_action <> 'read' then perform pg_advisory_xact_lock(hashtextextended(p_chat::text,0)); end if;
  if p_action='pick' then
    if p_text is null or p_text not in ('Sunset walk','Cook together','Video-call picnic','Photo scavenger hunt') then raise exception 'Choose a date idea'; end if;
    insert into private.couple_picks values(p_chat,w,u,p_text,null) on conflict do nothing;
  elsif p_action='choose_partner' then
    insert into private.partner_choices(member,chat) values(u,p_chat)
    on conflict(member) do update set chat=excluded.chat;
  elsif p_action='unchoose_partner' then
    delete from private.partner_choices where chat=p_chat and member=u;
  elsif p_action='surprise' then
    if coalesce(length(trim(p_text)),0) not between 1 and 500 or coalesce(length(trim(p_hint)),0) not between 1 and 160 or p_when is null or p_when <= now() then raise exception 'Add a hint, a plan and a future reveal time'; end if;
    insert into private.couple_surprises values(p_chat,u,trim(p_hint),trim(p_text),p_when)
    on conflict(chat,member) do update set hint=excluded.hint,detail=excluded.detail,reveal=excluded.reveal;
  elsif p_action='protect' then
    if not exists(select 1 from pg_catalog.pg_timezone_names where name=p_text) then raise exception 'Unknown time zone'; end if;
    declare yesterday date := (now() at time zone p_text)::date - 1;
    begin
      if (select count(distinct sender_id) from public.messages where conversation_id=p_chat and system_event is null and deleted_at is null and (created_at at time zone p_text)::date=yesterday-1)<2 then raise exception 'There was no streak to protect yesterday'; end if;
      if (select count(distinct sender_id) from public.messages where conversation_id=p_chat and system_event is null and deleted_at is null and (created_at at time zone p_text)::date=yesterday)>=2 then raise exception 'Your streak is already intact'; end if;
      insert into private.protected_streak_days values(p_chat,yesterday,date_trunc('month',yesterday)::date) on conflict do nothing;
      if not exists(select 1 from private.protected_streak_days where chat=p_chat and day=yesterday) then raise exception 'Protection already used this month'; end if;
    end;
  elsif p_action='workout' then
    insert into private.weekly_workouts values(p_chat,(now() at time zone 'UTC')::date,u) on conflict do nothing;
  elsif p_action='highlight' then
    if coalesce(length(trim(p_text)),0) not between 1 and 400 then raise exception 'Write a highlight (up to 400 characters)'; end if;
    insert into private.monthly_highlights values(p_chat,p_month,u,trim(p_text))
    on conflict(chat,month,member) do update set highlight=excluded.highlight;
  elsif p_action not in ('read','book') then raise exception 'Unknown activity'; end if;
  select choice,plan into mine,booked from private.couple_picks where chat=p_chat and member=u and week=w;
  select choice into theirs from private.couple_picks where chat=p_chat and member<>u and week=w;
  if p_action='book' then
    if mine is null or theirs is distinct from mine then raise exception 'Both partners must match first'; end if;
    if booked is null then
      if p_when is null or p_when<=now() then raise exception 'Choose a future date'; end if;
      new_plan := public.save_plan(null,p_chat,mine,p_when);
      booked := new_plan.id;
      update private.couple_picks set plan=booked where chat=p_chat and week=w;
    end if;
  end if;
  return jsonb_build_object('chosen',exists(select 1 from private.partner_choices where chat=p_chat and member=u),
    'partnerChosen',exists(select 1 from private.partner_choices where chat=p_chat and member<>u),'mine',mine,'partnerPicked',theirs is not null,'matched',coalesce(mine=theirs,false),'booked',booked,
    'surprises',coalesce((select jsonb_agg(jsonb_build_object('mine',member=u,'hint',hint,'at',reveal,'detail',case when member=u or reveal<=now() then detail end) order by reveal) from private.couple_surprises where chat=p_chat),'[]'::jsonb),
    'protectedDay',(select max(day) from private.protected_streak_days where chat=p_chat),
    'workouts',(select count(*) from private.weekly_workouts where chat=p_chat and day>=w),
    'journal',coalesce((select jsonb_agg(jsonb_build_object('day',day,'body',body) order by day) from public.journal_entries where conversation_id=p_chat and day>=p_month and day<p_month+interval '1 month'),'[]'::jsonb),
    'highlights',coalesce((select jsonb_agg(jsonb_build_object('mine',member=u,'text',highlight) order by member) from private.monthly_highlights where chat=p_chat and month=p_month),'[]'::jsonb));
end;
$$;
revoke all on function public.couple_activities(uuid,date,text,text,text,timestamptz) from public,anon;
grant execute on function public.couple_activities(uuid,date,text,text,text,timestamptz) to authenticated;
create or replace function public.get_streak(p_conversation_id uuid, p_tz text default 'UTC')
returns table (days integer, today_done boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz    text := coalesce(nullif(btrim(p_tz), ''), 'UTC');
  v_need  integer;
  v_today date;
  v_day   date;
  v_done  date[];
  v_count integer := 0;
begin
  perform private.require_active_user();
  if not private.is_conversation_member(p_conversation_id) then
    raise exception 'You are not a member of this conversation' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    v_tz := 'UTC';
  end if;
  select greatest(count(*), 2) into v_need
    from public.conversation_members where conversation_id = p_conversation_id and left_at is null;
  v_today := (now() at time zone v_tz)::date;

  select coalesce(array_agg(d order by d desc), '{}') into v_done
    from (
      select (m.created_at at time zone v_tz)::date as d
      from public.messages m
      where m.conversation_id = p_conversation_id
        and m.sender_id is not null
        and m.system_event is null
        and m.deleted_at is null
        and m.created_at > now() - interval '400 days'
      group by 1
      having count(distinct m.sender_id) >= v_need
      union select day from private.protected_streak_days where chat=p_conversation_id
    ) full_days;

  today_done := v_today = any(v_done);
  v_day := case when today_done then v_today else v_today - 1 end;
  while v_day = any(v_done) loop
    v_count := v_count + 1;
    v_day := v_day - 1;
  end loop;
  days := v_count;
  return next;
end;
$$;
commit;
