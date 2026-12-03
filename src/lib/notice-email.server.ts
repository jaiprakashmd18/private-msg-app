import "server-only";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";

export async function deliverNoticeEmails() {
  const key = process.env.RESEND_API_KEY, from = process.env.INVITE_FROM_EMAIL;
  if (!key || !from) throw new Error("Announcement email sender is unconfigured");
  const db = getSupabaseServiceClient();
  for (let i = 0; i < 8; i++) {
    const { data, error } = await db.rpc("claim_notice_email_batch").maybeSingle<{
      batch: string; title: string; body: string; addresses: string[];
    }>();
    if (error) throw error;
    if (!data) return;
    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST", signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer "+key, "Content-Type":"application/json", "Idempotency-Key":"loveline-notice/"+data.batch },
      body: JSON.stringify(data.addresses.map(address=>({from,to:[address],subject:"Loveline · "+data.title,text:data.body+"\n\nLoveline · https://www.loveline.space"}))),
    });
    if (!response.ok) throw new Error("Announcement email provider returned "+response.status);
    const done = await db.rpc("finish_notice_email_batch",{p_batch:data.batch});
    if (done.error) throw done.error;
    await new Promise(resolve=>setTimeout(resolve,550));
  }
}
