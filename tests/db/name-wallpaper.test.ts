import { expect, it } from "vitest";
import { asUser, createUser, directConversation } from "./helpers";

it("requires a nonblank confirmed name and shares wallpaper only inside the chat", async () => {
  const a = await createUser(), b = await createUser(), other = await createUser();
  const chat = await directConversation(a.id,b.id);
  await expect(asUser(a.id,"select public.confirm_display_name($1)",[" \t "])).rejects.toThrow();
  await asUser(a.id,"select public.confirm_display_name('  Jai  ')");
  expect((await asUser(a.id,"select display_name,name_confirmed from public.profiles where id=$1",[a.id]))[0])
    .toMatchObject({display_name:"Jai",name_confirmed:true});
  await expect(asUser(a.id,"update public.profiles set display_name='' where id=$1",[a.id])).rejects.toThrow();
  const path = chat+"/"+a.id+"/test.jpg";
  await asUser(a.id,"insert into storage.objects(bucket_id,name) values ('chat-wallpapers',$1)",[path]);
  await asUser(a.id,"select public.set_shared_wallpaper($1,$2)",[chat,path]);
  expect((await asUser(b.id,"select wallpaper_path from public.shared_chat_style where conversation_id=$1",[chat]))[0]).toMatchObject({wallpaper_path:path});
  expect(await asUser(b.id,"select name from storage.objects where name=$1",[path])).toHaveLength(1);
  expect(await asUser(other.id,"select name from storage.objects where name=$1",[path])).toHaveLength(0);
  await expect(asUser(other.id,"select public.set_shared_wallpaper($1,null)",[chat])).rejects.toThrow();
  await asUser(b.id,"select public.set_shared_wallpaper($1,null)",[chat]);
  expect((await asUser(a.id,"select wallpaper_path from public.shared_chat_style where conversation_id=$1",[chat]))[0]).toMatchObject({wallpaper_path:null});
});
