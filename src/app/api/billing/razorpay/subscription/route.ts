import { AppError, handleRouteError } from "@/lib/errors";
import { requireBillingMember } from "@/lib/billing-access.server";
import { applyRazorpayMonthly, razorpayApi, razorpayMonthlyConfigured, razorpayMonthlyPlan, safeRazorpayLink } from "@/lib/razorpay-monthly.server";
import { getSupabaseServiceClient } from "@/lib/supabase/admin";

type Reservation = { attempt: string; expires_at: string; checkout_url: string | null; subscription_id: string | null };

export async function POST(request: Request) {
  try {
    const { user_id: userId } = await requireBillingMember(request, true);
    if (!razorpayMonthlyConfigured()) throw new AppError("Monthly checkout is unavailable.", 503);

    const plan = razorpayMonthlyPlan(request.headers.get("x-vercel-ip-country"));
    if (!plan.id || !/^plan_[A-Za-z0-9]+$/.test(plan.id)) throw new AppError("Monthly plan is unavailable.", 503);
    const planResponse = await razorpayApi(`plans/${plan.id}`);
    if (!planResponse.ok) throw new AppError("Could not load the monthly price.", 502);
    const price = await planResponse.json();
    if (price.period !== "monthly" || price.interval !== 1 || price.item?.currency !== plan.currency ||
      !Number.isSafeInteger(price.item?.amount) || price.item.amount <= 0 ||
      (plan.currency === "INR" && price.item.amount !== 39900)) {
      throw new AppError("Monthly price is unavailable.", 503);
    }

    const service = getSupabaseServiceClient();
    const attempt = crypto.randomUUID();
    const { data: reservation, error } = await service.rpc("reserve_razorpay_monthly", {
      p_user: userId, p_attempt: attempt,
    }).single<Reservation>();
    if (error) throw error;
    if (reservation.attempt !== attempt) {
      const url = safeRazorpayLink(reservation.checkout_url);
      if (url && Date.parse(reservation.expires_at) > Date.now()) return Response.json({ ok: true, url });
      if (reservation.subscription_id) await applyRazorpayMonthly(reservation.subscription_id);
      throw new AppError("A subscription is already open. Check your Plus status or try again later.", 409);
    }

    const response = await razorpayApi("subscriptions", {
      method: "POST",
      body: JSON.stringify({
        plan_id: plan.id, total_count: 12, customer_notify: false,
        expire_by: Math.floor(Date.parse(reservation.expires_at) / 1000),
        notes: { user_id: userId, attempt, plan: "plus_monthly" },
      }),
    });
    if (!response.ok) throw new AppError("Could not start Razorpay checkout.", 502);
    const subscription = await response.json();
    const url = safeRazorpayLink(subscription.short_url);
    if (!url || typeof subscription.id !== "string" || !/^sub_[A-Za-z0-9]+$/.test(subscription.id)) {
      throw new AppError("Razorpay did not return a checkout link.", 502);
    }
    const saved = await service.rpc("finish_razorpay_monthly", {
      p_user: userId, p_attempt: attempt, p_subscription: subscription.id, p_url: url,
    });
    if (saved.error || !saved.data) throw new AppError("Could not save your checkout.", 502);
    return Response.json({ ok: true, url });
  } catch (error) {
    return handleRouteError("razorpay/monthly", error);
  }
}
