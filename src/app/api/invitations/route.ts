import { z } from "zod";
import { AppError, handleRouteError } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { inviteContact } from "@/lib/data/chat";
import { getSupabaseServerClient } from "@/lib/supabase/server";

const input = z.object({ email: z.email().max(254), name: z.string().max(80) });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { email, name } = input.parse(await readJson(request));
    const supabase = await getSupabaseServerClient();
    const address = email.toLowerCase();
    const invite = await inviteContact(supabase, address, name).catch(error => {
      if (["22023", "22001", "42501", "PT429"].includes(error?.code)) {
        throw new AppError(error.code === "42501" ? "This invitation is unavailable." : error.message,
          error.code === "PT429" ? 429 : 400);
      }
      throw error;
    });

    const { data: invitation, error: linkError } = await supabase.from("invitations")
      .select("id").eq("email", address).single<{ id: string }>();
    if (linkError) throw linkError;
    const invitePath = `/join/${invitation.id}`;
    const inviteUrl = `https://www.loveline.space${invitePath}`;

    let emailSent = false;
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.INVITE_FROM_EMAIL;
    if (apiKey && from) {
      const { data: reserved } = await supabase.rpc("reserve_invite_email", { p_email: address });
      if (reserved) {
        try {
          const response = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              from, to: [address], subject: "You’re invited to Loveline",
              text: `Someone invited you to chat on Loveline. Open ${inviteUrl} and sign in with this email.`,
            }),
            signal: AbortSignal.timeout(8000),
          });
          emailSent = response.ok;
        } catch {
          // The invitation is already saved. The UI offers a share link.
        }
      }
    }
    return Response.json({ ...invite, emailSent, invitePath });
  } catch (error) {
    return handleRouteError("invitations", error);
  }
}
