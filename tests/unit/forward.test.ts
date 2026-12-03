import { expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Message } from "../../src/types/app";
import { forwardMessage } from "../../src/lib/data/forward";
import { fetchMessage, sendMessage } from "../../src/lib/data/chat";

vi.mock("../../src/lib/data/chat", () => ({ fetchMessage: vi.fn(), sendMessage: vi.fn(), uploadAttachment: vi.fn() }));
const db = { storage: { from: vi.fn() } } as unknown as SupabaseClient;

it("sends an independent copy without the original reply or sender", async () => {
  vi.mocked(fetchMessage).mockResolvedValue({ body: "Meet at seven", reply_to_id: "original" } as Message);
  await forwardMessage(db, "me", "source", "destination", "retry-key");
  expect(sendMessage).toHaveBeenCalledWith(db, { body: "Meet at seven", attachments: [], conversationId: "destination", clientId: "retry-key" });
});

it("rechecks view-once restrictions before accessing files", async () => {
  vi.mocked(fetchMessage).mockResolvedValue({ attachments: [{ view_once: true }] } as Message);
  vi.mocked(db.storage.from).mockClear();
  await expect(forwardMessage(db, "me", "source", "destination", "key")).rejects.toThrow("no longer available");
  expect(db.storage.from).not.toHaveBeenCalled();
});
