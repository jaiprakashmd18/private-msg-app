import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/reply-coach/route";

const access = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/access", () => ({ getAccess: access }));
vi.mock("@/lib/supabase/server", () => ({ getSupabaseServerClient: async () => ({ rpc }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function request(body: object) {
  return new Request("https://www.loveline.space/api/reply-coach", {
    method: "POST",
    headers: { origin: "https://www.loveline.space", host: "www.loveline.space" },
    body: JSON.stringify(body),
  });
}

it("blocks private user-supplied text and members without their own Plus", async () => {
  const provider = vi.fn();
  vi.stubGlobal("fetch", provider);
  access.mockResolvedValue({ is_active: true, is_plus: false });
  expect((await POST(request({ example: "missed_call" }))).status).toBe(403);
  expect((await POST(request({ example: "missed_call", text: "private" }))).status).toBe(400);
  expect(provider).not.toHaveBeenCalled();
  expect(rpc).not.toHaveBeenCalled();
});

it("sends a fictional prompt only after the Plus quota is recorded", async () => {
  vi.stubEnv("REPLY_COACH_ENABLED", "1");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  access.mockResolvedValue({ is_active: true, is_plus: true });
  rpc.mockResolvedValue({ data: 49, error: null });
  const provider = vi.fn().mockResolvedValue(Response.json({
    candidates: [{ content: { parts: [{ text: "Sorry I missed your call." }] } }],
  }));
  vi.stubGlobal("fetch", provider);
  const result = await POST(request({ example: "missed_call" }));
  expect(await result.json()).toEqual({ draft: "Sorry I missed your call.", remaining: 49 });
  expect(rpc).toHaveBeenCalledWith("use_reply_coach");
  expect(JSON.parse(provider.mock.calls[0]?.[1]?.body ?? "{}").contents?.[0]?.parts?.[0]?.text).toBe("I waited for your call last night. Were you busy?");
});

it("tries the alternate model on a model lookup failure and reports provider rate limits", async () => {
  vi.stubEnv("REPLY_COACH_ENABLED", "1");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_REPLY_MODEL", undefined);
  access.mockResolvedValue({ is_active: true, is_plus: true });
  rpc.mockResolvedValue({ data: 49, error: null });
  const provider = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", provider);
  const result = await POST(request({ example: "reconnect" }));
  expect(result.status).toBe(429);
  expect((await result.json()).error.code).toBe("gemini_quota");
  expect(provider.mock.calls.map(call => call[0])).toEqual([
    expect.stringContaining("gemini-3.1-flash-lite"),
    expect.stringContaining("gemini-2.5-flash-lite"),
  ]);
  expect(rpc).toHaveBeenCalledTimes(1);
});

it("generates ideas from preset topics and rejects arbitrary idea text", async () => {
  vi.stubEnv("REPLY_COACH_ENABLED", "1");
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  access.mockResolvedValue({ is_active: true, is_plus: true });
  rpc.mockResolvedValue({ data: 48, error: null });
  const provider = vi.fn().mockResolvedValue(Response.json({
    candidates: [{ content: { parts: [{ text: "Pack a picnic." }] } }],
  }));
  vi.stubGlobal("fetch", provider);
  expect((await POST(request({ idea: "anything else" }))).status).toBe(400);
  const result = await POST(request({ idea: "date" }));
  expect(await result.json()).toEqual({ draft: "Pack a picnic.", remaining: 48 });
  expect(JSON.parse(provider.mock.calls[0]?.[1]?.body ?? "{}").contents[0].parts[0].text).toContain("small budget");
  expect(rpc).toHaveBeenCalledTimes(1);
});
