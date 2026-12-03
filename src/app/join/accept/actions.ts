"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PARTNER_INVITE_COOKIE } from "@/lib/partner-invite";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/access";

export async function respondToPartnerInvite(form: FormData) {
  const jar = await cookies();
  const token = jar.get(PARTNER_INVITE_COOKIE)?.value;
  if (form.get("decision") === "later" || !token) {
    jar.delete(PARTNER_INVITE_COOKIE);
    redirect("/chat");
  }
  const access = await getAccess();
  if (!access?.is_active) redirect("/login");
  if (access.must_change_password) redirect("/set-password");

  const supabase = await getSupabaseServerClient();
  const { data, error } = await supabase.rpc("accept_partner_invite", { p_invite: token })
    .single<{ chat_id: string | null; request_status: string }>();
  if (error) redirect("/join/accept?status=unavailable");
  jar.delete(PARTNER_INVITE_COOKIE);
  if (data.chat_id) redirect(`/chat/${data.chat_id}`);
  if (data.request_status === "incoming") redirect("/chat");
  redirect(`/join/accept?status=${data.request_status === "pending" ? "sent" : "closed"}`);
}
