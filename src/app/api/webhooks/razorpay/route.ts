import { isPaidRazorpayOrder, parseRazorpayWebhook, verifyRazorpayWebhookSignature } from "@/lib/billing.server";
import { applyRazorpayMonthly } from "@/lib/razorpay-monthly.server";
import { logServerError } from "@/lib/errors";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return new Response("Not configured", { status: 503 });

  const payload = await request.text();
  if (!verifyRazorpayWebhookSignature(payload, request.headers.get("x-razorpay-signature"), secret)) {
    return new Response("Bad signature", { status: 400 });
  }

  let event: { event?: string; payload?: { subscription?: { entity?: { id?: string } }; payment?: { entity?: { order_id?: string } }; order?: { entity?: { id?: string } } } };
  try {
    event = JSON.parse(payload);
  } catch {
    return new Response("Bad payload", { status: 400 });
  }
  if (event?.event?.startsWith("subscription.")) {
    const id = event.payload?.subscription?.entity?.id;
    if (!id || !/^sub_[A-Za-z0-9]+$/.test(id)) return new Response("Missing subscription", { status: 400 });
    try {
      await applyRazorpayMonthly(id);
      return Response.json({ ok: true });
    } catch (error) {
      logServerError("webhooks/razorpay/monthly", error);
      return new Response("Apply failed", { status: 500 });
    }
  }
  if (event?.event !== "payment.captured" && event?.event !== "order.paid") {
    return Response.json({ ok: true, ignored: true });
  }
  const id = event.payload?.order?.entity?.id ?? event.payload?.payment?.entity?.order_id;
  if (!id || !/^order_[A-Za-z0-9]+$/.test(id)) return Response.json({ ok: true, ignored: true });

  const keyId = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return new Response("Not configured", { status: 503 });

  try {
    // The payment event can omit the order's notes. Read the paid order from Razorpay.
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
    const response = await fetch(`https://api.razorpay.com/v1/orders/${id}`, {
      headers: { authorization: `Basic ${auth}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return new Response("Order lookup failed", { status: 502 });
    const order = await response.json();
    if (order.id !== id) return new Response("Invalid order", { status: 502 });
    if (order.notes?.plan !== "plus_lifetime") return Response.json({ ok: true, ignored: true });
    if (!isPaidRazorpayOrder(order)) return new Response("Order payment pending", { status: 503 });
    const update = parseRazorpayWebhook({ event: "order.paid", payload: { order: { entity: order } } });
    if (!update) return new Response("Invalid order", { status: 400 });

    const { error } = await getSupabaseServiceClient().rpc("server_apply_subscription", {
      p_user_id: update.userId,
      p_source: update.source,
      p_status: update.status,
      p_current_period_end: update.currentPeriodEnd,
      p_external_customer: update.externalCustomer,
      p_external_sub: update.externalSub,
      p_cancel_at_period_end: update.cancelAtPeriodEnd,
    });
    if (error) throw error;
  } catch (error) {
    logServerError("webhooks/razorpay", error);
    return new Response("Apply failed", { status: 500 });
  }
  return Response.json({ ok: true });
}
