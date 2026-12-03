import { isOfficialAccount } from "@/lib/official-account";
import { z } from "zod";
import { getAccess } from "@/lib/access";
import { handleRouteError, jsonError } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { deliverNoticeEmails } from "@/lib/notice-email.server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const access = await getAccess();
    if (!access?.is_active || access.must_change_password || (access.role !== "admin" || !isOfficialAccount(access.email))) return jsonError("Official owner access required",403);
    if (!process.env.RESEND_API_KEY || !process.env.INVITE_FROM_EMAIL) return jsonError("Configure the Resend sender first.",503);
    const input = z.union([z.strictObject({retry:z.literal(true)}),z.strictObject({
      id:z.uuid(), title:z.string().trim().min(1).max(100).regex(/^[^\r\n]+$/), body:z.string().trim().min(1).max(1200), expires:z.iso.datetime(),
    })]).parse(await readJson(request));
    if (!("retry" in input)) {
      const db = await getSupabaseServerClient();
      const {error} = await db.rpc("publish_service_announcement",{p_id:input.id,p_title:input.title,p_body:input.body,p_expires:input.expires});
      if(error) throw error;
    }
    try { await deliverNoticeEmails(); }
    catch { return Response.json({message:"Email delivery is delayed. Retry queued emails in a minute."}); }
    return Response.json({message:"Email queue processed. Larger broadcasts may have more batches waiting."});
  } catch(error) { return handleRouteError("announcement",error); }
}
