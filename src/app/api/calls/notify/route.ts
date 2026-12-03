import { AppError, handleRouteError } from "@/lib/errors";
import { assertSameOrigin, readJson } from "@/lib/http";
import { notifyCall } from "@/lib/push.server";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { uuidSchema } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const body = (await readJson(request)) as { callId?: unknown };
    const callId = uuidSchema.parse(body.callId);

    const supabase = await getSupabaseServerClient();
    const { data } = await supabase.auth.getClaims();
    const senderId = data?.claims?.sub;
    if (!senderId) throw new AppError("Not signed in", 401, "unauthenticated");

    const service = getSupabaseServiceClient();
    const origin = new URL(request.url).origin;
    const sent = await notifyCall(service, callId, senderId, origin);
    return Response.json({ ok: true, sent });
  } catch (error) {
    return handleRouteError("calls/notify", error);
  }
}
