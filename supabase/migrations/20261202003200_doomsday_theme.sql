begin;
alter table public.shared_chat_style drop constraint shared_chat_style_theme_check;
alter table public.shared_chat_style add constraint shared_chat_style_theme_check
  check (theme in ('midnight-rose', 'moonlight', 'ember', 'doomsday'));

create or replace function public.set_shared_chat_theme(p_chat uuid, p_theme text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_active_user();
  if not private.is_conversation_member(p_chat)
    or not exists (select 1 from public.conversations where id = p_chat and kind = 'direct') then
    raise exception 'Shared themes are available in your one-to-one chats' using errcode = '42501';
  end if;
  if p_theme is not null and p_theme not in ('midnight-rose', 'moonlight', 'ember', 'doomsday') then
    raise exception 'Choose a supported theme' using errcode = '22023';
  end if;
  insert into public.shared_chat_style (conversation_id, theme) values (p_chat, p_theme)
  on conflict (conversation_id) do update set theme = excluded.theme;
end;
$$;
commit;
