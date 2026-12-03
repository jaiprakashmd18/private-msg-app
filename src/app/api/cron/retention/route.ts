import { deliverSignupAlerts } from "@/lib/signup-email.server";
import { deliverNoticeEmails } from "@/lib/notice-email.server";
import { timingSafeEqual } from "node:crypto";
import { handleRouteError, jsonError } from "@/lib/errors";
import { removeStorageObjects } from "@/lib/storage.server";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Daily retention job, triggered by Vercel Cron (see vercel.json). */
export async function GET(request: Request) {
  try {
    if (!authorized(request)) return jsonError("Unauthorized", 401, "unauthorized");
    const service = getSupabaseServiceClient();
    const { data, error } = await service.rpc("server_run_retention_purge");
    if (error) throw error;
    const result = data as { messages_deleted: number; audit_deleted: number; storage_paths: string[] };
    const filesRemoved = await removeStorageObjects(service, result.storage_paths ?? []);
    if (process.env.RESEND_API_KEY && process.env.INVITE_FROM_EMAIL) {
      try { await deliverSignupAlerts(); }
      finally { await deliverNoticeEmails(); }
    }
    return Response.json({
      ok: true,
      messagesDeleted: result.messages_deleted,
      auditDeleted: result.audit_deleted,
      filesRemoved,
    });
  } catch (error) {
    return handleRouteError("cron/retention", error);
  }
}
