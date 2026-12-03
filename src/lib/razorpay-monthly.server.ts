import "server-only";

const currencyForCountry: Record<string, string> = {
  IN: "INR", GE: "GEL", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD",
  DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR",
};

export function razorpayMonthlyPlan(country: string | null) {
  const currency = currencyForCountry[country ?? ""];
  const localPlan = currency && process.env[`RAZORPAY_MONTHLY_PLAN_${currency}`];
  return localPlan
    ? { id: localPlan, currency }
    : { id: process.env.RAZORPAY_MONTHLY_PLAN_INR, currency: "INR" };
}

export function razorpayMonthlyConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_MONTHLY_PLAN_INR &&
    (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID) &&
    process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET);
}

export function razorpayApi(path: string, init?: RequestInit) {
  const key = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!key || !secret) throw new Error("Razorpay is not configured");
  return fetch(`https://api.razorpay.com/v1/${path}`, {
    ...init,
    cache: "no-store",
    headers: { authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`, "content-type": "application/json" },
    signal: AbortSignal.timeout(8000),
  });
}

export function safeRazorpayLink(link: unknown): string | null {
  if (typeof link !== "string") return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" && !url.username && !url.password &&
      ["rzp.io", "razorpay.com", "checkout.razorpay.com"].includes(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

export async function applyRazorpayMonthly(subscriptionId: string) {
  const response = await razorpayApi(`subscriptions/${subscriptionId}`);
  if (!response.ok) throw new Error("Subscription lookup failed");
  const sub = await response.json();
  if (sub.id !== subscriptionId || sub.notes?.plan !== "plus_monthly") return false;
  const paidEnd = Number.isSafeInteger(sub.current_end) && sub.current_end > 0 && sub.paid_count > 0
    ? new Date(sub.current_end * 1000) : null;
  const terminal = ["cancelled", "completed", "expired"].includes(sub.status);
  const active = Boolean(paidEnd && paidEnd.getTime() > Date.now() && sub.status !== "expired");
  const { getSupabaseServiceClient } = await import("@/lib/supabase/admin");
  const result = await getSupabaseServiceClient().rpc("apply_razorpay_monthly", {
    p_subscription: subscriptionId, p_user: sub.notes.user_id, p_attempt: sub.notes.attempt,
    p_status: active ? "active" : "canceled", p_end: paidEnd?.toISOString() ?? null,
    p_ending: terminal || Boolean(sub.has_scheduled_changes), p_terminal: terminal && !active,
  });
  if (result.error) throw result.error;
  return Boolean(result.data);
}
