import { randomUUID } from "node:crypto";
import { expect,it } from "vitest";
import { asOwner,asUser,createUser,officialOwner } from "./helpers";

it("publishes once, limits publishing to the verified owner and hides the recipient queue",async()=>{
  const admin=await createUser({role:"admin"}), member=await createUser(), id=randomUUID();
  const query="select public.publish_service_announcement($1,'Maintenance','Back soon',now()+interval '1 hour')";
  await expect(asUser(member.id,query,[id])).rejects.toThrow();
  await expect(asUser(admin.id,query,[id])).rejects.toThrow();
  const owner = await officialOwner();
  const dm = "select * from public.request_direct_chat($1)";
  await expect(asUser(admin.id,dm,[member.id])).rejects.toThrow();
  expect((await asUser(owner.id,dm,[member.id]))[0].request_status).toBe("accepted");
  await asUser(owner.id,query,[id]);
  await asUser(owner.id,query,[id]);
  expect(await asUser(member.id,"select title from public.service_announcements where id=$1",[id])).toEqual([{title:"Maintenance"}]);
  await expect(asUser(member.id,"select * from public.claim_notice_email_batch()")).rejects.toThrow();
  expect(await asOwner("select count(*)::int n from private.notice_email_batches b,unnest(b.addresses) address where notice=$1 and address=$2",[id,member.email])).toEqual([{n:1}]);
  await asOwner("update public.service_announcements set expires_at=now() where id=$1",[id]);
  expect(await asUser(member.id,"select id from public.service_announcements where id=$1",[id])).toHaveLength(0);
});

it("allows official updates and rejects replies even from another admin", async () => {
  const owner = await officialOwner();
  const recipient = await createUser({ role: "admin" });
  const [thread] = await asUser(owner.id, "select chat_id from public.request_direct_chat($1)", [recipient.id]);
  const send = "select id from public.send_message($1,$2,'Update','[]',null)";
  expect(await asUser(owner.id, send, [thread.chat_id,randomUUID()])).toHaveLength(1);
  await expect(asUser(recipient.id, send, [thread.chat_id,randomUUID()])).rejects.toThrow(/verified Loveline owner/);
});
