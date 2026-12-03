import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/razorpay/route";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseServiceClient: () => ({ rpc }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rpc.mockReset();
});

it("activates the buyer from the paid order even when checkout never calls verify", async () => {
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test-webhook");
  vi.stubEnv("RAZORPAY_KEY_ID", "test-key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  const buyer = "fb850ee2-11c0-43cf-8f92-1f68da6b06d3";
  const lookup = vi.fn().mockResolvedValue(Response.json({
    id: "order_fixture", status: "paid", notes: { user_id: buyer, plan: "plus_lifetime" },
  }));
  vi.stubGlobal("fetch", lookup);
  rpc.mockResolvedValue({ error: null });
  const body = JSON.stringify({
    event: "payment.captured", payload: { payment: { entity: { order_id: "order_fixture", notes: {} } } },
  });
  const signature = createHmac("sha256", "test-webhook").update(body).digest("hex");
  const request = new Request("https://www.loveline.space/api/webhooks/razorpay", {
    method: "POST", body, headers: { "x-razorpay-signature": signature },
  });

  expect((await POST(request)).status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("server_apply_subscription", expect.objectContaining({
    p_user_id: buyer, p_source: "razorpay", p_status: "active", p_current_period_end: null,
    p_external_sub: "order_fixture",
  }));
});

it("updates monthly access from the canonical paid subscription", async () => {
  vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "test-webhook");
  vi.stubEnv("RAZORPAY_KEY_ID", "test-key");
  vi.stubEnv("RAZORPAY_KEY_SECRET", "test-secret");
  const user = "fb850ee2-11c0-43cf-8f92-1f68da6b06d3";
  const attempt = "de5d8c36-2c02-43bf-85d3-1110e88ce356";
  const end = Math.floor(Date.now() / 1000) + 86400;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    id: "sub_fixture", status: "active", current_end: end, paid_count: 2,
    notes: { plan: "plus_monthly", user_id: user, attempt },
  })));
  rpc.mockResolvedValue({ data: true, error: null });
  const body = JSON.stringify({
    event: "subscription.charged", payload: { subscription: { entity: { id: "sub_fixture" } } },
  });
  const signature = createHmac("sha256", "test-webhook").update(body).digest("hex");

  const response = await POST(new Request("https://www.loveline.space/api/webhooks/razorpay", {
    method: "POST", body, headers: { "x-razorpay-signature": signature },
  }));
  expect(response.status).toBe(200);
  expect(rpc).toHaveBeenCalledWith("apply_razorpay_monthly", {
    p_subscription: "sub_fixture", p_user: user, p_attempt: attempt, p_status: "active",
    p_end: new Date(end * 1000).toISOString(), p_ending: false, p_terminal: false,
  });
});
