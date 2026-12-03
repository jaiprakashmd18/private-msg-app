import { AppError, handleRouteError } from "@/lib/errors";
import { requireBillingMember } from "@/lib/billing-access.server";
import { applyRazorpayMonthly, razorpayApi } from "@/lib/razorpay-monthly.server";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const { user_id: userId } = await requireBillingMember(request);
    const supabase = await getSupabaseServerClient();
    const { data, error } = await supabase.from("subscriptions").select("external_sub")
      .eq("user_id", userId).eq("source", "razorpay").maybeSingle<{ external_sub: string | null }>();
    if (error) throw error;
    const id = data?.external_sub;
    if (!id || !/^sub_[A-Za-z0-9]+$/.test(id)) throw new AppError("No monthly subscription found.", 404);

    const lookup = await razorpayApi(`subscriptions/${id}`);
    if (!lookup.ok) throw new AppError("Could not look up the subscription.", 502);
    const subscription = await lookup.json();
    if (subscription.id !== id || subscription.notes?.user_id !== userId ||
        subscription.notes?.plan !== "plus_monthly") throw new AppError("No monthly subscription found.", 404);
    if (!subscription.has_scheduled_changes && !["cancelled", "completed", "expired"].includes(subscription.status)) {
      const result = await razorpayApi(`subscriptions/${id}/cancel`, {
        method: "POST", body: JSON.stringify({ cancel_at_cycle_end: true }),
      });
      if (!result.ok) throw new AppError("Could not cancel renewal.", 502);
    }
    await applyRazorpayMonthly(id);
    return Response.json({ ok: true });
  } catch (error) {
    return handleRouteError("razorpay/monthly/cancel", error);
  }
}
