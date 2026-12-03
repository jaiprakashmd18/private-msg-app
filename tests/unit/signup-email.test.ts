import { afterEach, expect, it, vi } from "vitest";
import { deliverSignupAlerts } from "@/lib/signup-email.server";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseServiceClient: () => ({ rpc }) }));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); rpc.mockReset(); });

it.each([200, 503])("acknowledges only accepted signup emails (HTTP %i)", async status => {
  vi.stubEnv("RESEND_API_KEY", "test");
  vi.stubEnv("INVITE_FROM_EMAIL", "Loveline <sender@example.test>");
  rpc.mockReturnValueOnce({ maybeSingle: async () => ({ data: { user_id: "abc", email: "new@example.test" } }) })
    .mockResolvedValueOnce({ error: null });
  const send = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", send);
  if (status === 200) await deliverSignupAlerts("abc");
  else await expect(deliverSignupAlerts("abc")).rejects.toThrow("503");
  const options = send.mock.calls[0]![1];
  expect(JSON.parse(options.body).to).toEqual(["jaiprakashmdofficial@gmail.com"]);
  expect(options.headers["Idempotency-Key"]).toBe("loveline-signup/abc");
  expect(rpc).toHaveBeenCalledTimes(status === 200 ? 2 : 1);
});
