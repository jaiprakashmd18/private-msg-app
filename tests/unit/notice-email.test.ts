import { afterEach, expect, it, vi } from "vitest";
import { deliverNoticeEmails } from "@/lib/notice-email.server";

const rpc = vi.hoisted(()=>vi.fn());
vi.mock("server-only",()=>({}));
vi.mock("@/lib/supabase/admin",()=>({getSupabaseServiceClient:()=>({rpc})}));
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetAllMocks();});

it("sends separate emails and only marks the batch accepted after Resend accepts it",async()=>{
  vi.stubEnv("RESEND_API_KEY","test");
  vi.stubEnv("INVITE_FROM_EMAIL","notice@example.com");
  const data={batch:"batch1",title:"Maintenance",body:"Back soon",addresses:["a@example.com","b@example.com"]};
  const claim=(value: typeof data|null)=>({maybeSingle:async()=>({data:value,error:null})});
  rpc.mockReturnValueOnce(claim(data)).mockReturnValueOnce(claim(data)).mockResolvedValueOnce({error:null}).mockReturnValueOnce(claim(null));
  const send=vi.fn().mockResolvedValueOnce(new Response(null,{status:429})).mockResolvedValueOnce(new Response(null,{status:200}));
  vi.stubGlobal("fetch",send);
  await expect(deliverNoticeEmails()).rejects.toThrow(/429/);
  expect(rpc).not.toHaveBeenCalledWith("finish_notice_email_batch",expect.anything());
  await deliverNoticeEmails();
  expect(rpc).toHaveBeenCalledWith("finish_notice_email_batch",{p_batch:"batch1"});
  const request=send.mock.calls[0]?.[1];
  expect(JSON.parse(request.body).map((m:{to:string[]})=>m.to)).toEqual([["a@example.com"],["b@example.com"]]);
  expect(request.headers["Idempotency-Key"]).toEqual(send.mock.calls[1]?.[1].headers["Idempotency-Key"]);
});
