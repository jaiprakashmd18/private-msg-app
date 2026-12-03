import { randomUUID } from "node:crypto";
import { expect,it } from "vitest";
import { asOwner, asUser, createUser, directConversation, officialOwner } from "./helpers";

it("logs unanswered calls once, including abandoned rings, and omits answered calls", async () => {
  const a=await createUser(), b=await createUser(), other=await createUser();
  const chat=await directConversation(a.id,b.id);
  const signal=(user:string,id:string,event:string) => asUser(user,"select public.signal_direct_call($1,$2,$3)",[chat,id,event]);
  const entries=() => asOwner("select system_event from public.messages where conversation_id=$1 and system_event->>'type'='missed_call'",[chat]);
  const id=randomUUID();
  await signal(a.id,id,"voice");
  await signal(b.id,id,"end");
  await signal(a.id,id,"end");
  expect(await entries()).toEqual([{system_event:{type:"missed_call",mode:"voice",caller:a.id,recipient:b.id}}]);
  const answered=randomUUID();
  await signal(b.id,answered,"video");
  await signal(a.id,answered,"ready");
  await signal(b.id,answered,"end");
  expect(await entries()).toHaveLength(1);
  await asOwner("update private.call_rings set started=now()-interval '1 minute' where sender=$1",[a.id]);
  await signal(a.id,randomUUID(),"video");
  await asOwner("update private.unanswered_calls set due_at=now() where chat=$1",[chat]);
  await expect(asUser(other.id,"select public.collect_missed_calls($1)",[chat])).rejects.toThrow();
  await asUser(b.id,"select public.collect_missed_calls($1)",[chat]);
  expect(await entries()).toHaveLength(2);
});

it("requires Plus and reveals neither photo nor caption until both partners submit", async () => {
  const a=await createUser(), b=await createUser(), outsider=await createUser(), owner=await officialOwner();
  const chat=await directConversation(a.id,b.id);
  const read=(id:string) => asUser(id,"select * from public.together_cards($1,(now() at time zone 'UTC')::date)",[chat]);
  const submit=(id:string,text:string) => asUser(id,"select public.submit_together_card($1,(now() at time zone 'UTC')::date,$2,'/9j/2Q==')",[chat,text]);
  await expect(submit(a.id,"Free")).rejects.toThrow();
  await asUser(owner.id,"select public.admin_set_plus($1,true)",[a.id]);
  await submit(a.id,"Garden");
  expect(await read(b.id)).toEqual([{mine:false,caption:null,photo:null}]);
  await expect(read(outsider.id)).rejects.toThrow();
  await submit(a.id,"Duplicate");
  await submit(b.id,"Kitchen");
  expect((await read(b.id)).map(c => [c.caption,c.photo])).toEqual([["Kitchen","/9j/2Q=="],["Garden","/9j/2Q=="]]);
});
