import "server-only";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";

export async function deliverSignupAlerts(userId?: string) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.INVITE_FROM_EMAIL;
  if (!key || !from) throw new Error("Signup email sender is unconfigured");
  const db = getSupabaseServiceClient();
  for (let i = 0; i < (userId ? 1 : 40); i++) {
    const { data, error } = await db.rpc("claim_signup_alert", { p_user: userId ?? null })
      .maybeSingle<{ user_id: string; email: string }>();
    if (error) throw error;
    if (!data) return;
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(8000),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `loveline-signup/${data.user_id}` },
      body: JSON.stringify({ from, to: ["jaiprakashmdofficial@gmail.com"], subject: "New Loveline account", text: `A new Loveline account was created with the email address ${data.email}.` }),
    });
    if (!response.ok) throw new Error(`Signup email provider returned ${response.status}`);
    const finished = await db.rpc("finish_signup_alert", { p_user: data.user_id });
    if (finished.error) throw finished.error;
    if (!userId) await new Promise(resolve => setTimeout(resolve, 550));
  }
}
