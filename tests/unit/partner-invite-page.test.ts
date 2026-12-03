import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import AcceptInvite from "@/app/join/accept/page";

vi.mock("next/headers", () => ({ cookies: async () => ({ has: () => true }) }));
vi.mock("@/lib/access", () => ({ getAccess: async () => ({ is_active: true }) }));
vi.mock("@/app/join/accept/actions", () => ({ respondToPartnerInvite: async () => {} }));

it("submits both invitation decisions through the form", async () => {
  const html = renderToStaticMarkup(await AcceptInvite({
    params: Promise.resolve({}),
    searchParams: Promise.resolve({}),
  }));
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*value="accept"[^>]*name="decision"[^>]*>Send chat request/);
  expect(html).toMatch(/<button[^>]*type="submit"[^>]*value="later"[^>]*name="decision"[^>]*>Skip for now/);
});
