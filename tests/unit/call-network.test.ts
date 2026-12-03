import { afterEach, expect, it, vi } from "vitest";
import { DirectCall } from "../../src/lib/direct-call";

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("keeps negotiating when the first network candidate takes over eight seconds", async () => {
  vi.useFakeTimers();
  class Peer extends EventTarget {
    iceGatheringState = "gathering";
    localDescription = { type: "offer", sdp: "v=0" };
    createOffer = async () => this.localDescription;
    setLocalDescription = async () => {};
    close() {}
  }
  const peer = new Peer();
  vi.stubGlobal("RTCPeerConnection", class { constructor() { return peer; } });
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [] }) } });
  vi.stubGlobal("fetch", async () => Response.json({ iceServers: [] }));
  const send = vi.fn(async () => {});
  const notify = vi.fn();
  const session = new DirectCall(send, () => {}, notify);
  await session.start("chat", "peer", "voice");
  const negotiation = session.receive({ id: session.current!.id, chat: "chat", sender: "peer", event: "ready", data: "" });
  await vi.advanceTimersByTimeAsync(9000);
  peer.localDescription.sdp += "\r\na=candidate:example";
  peer.iceGatheringState = "complete";
  peer.dispatchEvent(new Event("icegatheringstatechange"));
  await negotiation;
  expect(notify).not.toHaveBeenCalled();
  expect(send).toHaveBeenCalledWith(expect.anything(), "offer", peer.localDescription.sdp);
  session.end(false);
});
