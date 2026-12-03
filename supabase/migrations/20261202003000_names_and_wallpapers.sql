begin;
alter table public.profiles add column if not exists name_confirmed boolean not null default false;
create or replace function public.confirm_display_name(p_name text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid := private.require_active_user(); n text := regexp_replace(p_name,'^\s+|\s+$','','g');
begin
  if n is null or char_length(n) not between 1 and 60 then raise exception 'Enter a name of 1 to 60 characters'; end if;
  update public.profiles set display_name=n,name_confirmed=true where id=u;
end; $$;
alter table public.profiles add constraint confirmed_name_present check (not name_confirmed or (display_name is not null and display_name ~ '\S'));
alter table public.shared_chat_style add column wallpaper_path text;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('chat-wallpapers','chat-wallpapers',false,2097152,array['image/jpeg']);
create policy "Members read chat wallpapers" on storage.objects for select to authenticated using (
 bucket_id='chat-wallpapers' and private.is_active_user() and private.is_conversation_member(private.try_uuid(split_part(name,'/',1))));
create policy "Members upload chat wallpapers" on storage.objects for insert to authenticated with check (
 bucket_id='chat-wallpapers' and private.is_active_user() and private.is_conversation_member(private.try_uuid(split_part(name,'/',1)))
 and split_part(name,'/',2)=auth.uid()::text);
create or replace function public.set_shared_wallpaper(p_chat uuid,p_path text) returns void
language plpgsql security definer set search_path='' as $$
declare u uuid := private.require_active_user();
begin
 if not private.is_conversation_member(p_chat) or not exists(select 1 from public.conversations where id=p_chat and kind='direct') then raise exception 'A direct chat is required' using errcode='42501'; end if;
 if p_path is not null and (split_part(p_path,'/',1)<>p_chat::text or split_part(p_path,'/',2)<>u::text or not exists(select 1 from storage.objects where bucket_id='chat-wallpapers' and name=p_path)) then raise exception 'Invalid wallpaper'; end if;
 insert into public.shared_chat_style(conversation_id,wallpaper_path) values(p_chat,p_path)
 on conflict(conversation_id) do update set wallpaper_path=excluded.wallpaper_path;
end; $$;
revoke all on function public.confirm_display_name(text), public.set_shared_wallpaper(uuid,text) from public,anon;
grant execute on function public.confirm_display_name(text), public.set_shared_wallpaper(uuid,text) to authenticated;
commit;
