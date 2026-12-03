"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { sendMessage } from "@/lib/data/chat";
import { requestPushForMessage } from "@/lib/pwa-client";
import { flush, queued, revise, type QueuedText } from "../../../public/offline-outbox.js";

export function OutboxDelivery() {
  const { access, supabase } = useApp();
  useEffect(() => {
    const run = () => { void flush(access.user_id, async row => {
      const message = await sendMessage(supabase, { conversationId: row.chat, clientId: row.id, body: row.body });
      requestPushForMessage(message.id);
    }).catch(() => {}); };
    run();
    const timer = setInterval(run, 10000);
    window.addEventListener("online", run);
    return () => { clearInterval(timer); window.removeEventListener("online",run); };
  }, [access.user_id, supabase]);
  return null;
}

export function TextOutbox({ chat }: { chat: string }) {
  const { access } = useApp();

  const [rows,setRows] = useState<QueuedText[]>([]);


  useEffect(() => {
    const sync = () => {

      try { setRows(queued(access.user_id).filter(row => row.chat === chat)); }
      catch { setRows([]); }
    };
    sync();
    const events = ["online","offline","storage","loveline-outbox"];
    events.forEach(e => window.addEventListener(e,sync));
    return () => events.forEach(e => window.removeEventListener(e,sync));
  }, [chat,access.user_id]);
  if (!rows.length) return null;
  return <section aria-label="Offline outbox" className="grid max-h-52 gap-2 overflow-auto border-t p-3">
    {rows.map(row => <div key={row.id} className="break-words text-sm">
      {row.body} · {row.state === "failed" ? "Could not send" : row.state === "sending" ? "Confirming delivery…" : "Waiting for internet"}
      {row.state !== "sending" && <> <button className="underline" onClick={() => {
        const text = window.prompt("Edit queued message",row.body);
        if (text !== null) void revise(access.user_id,row.id,text);
      }}>Edit</button> <button className="underline" onClick={() => void revise(access.user_id,row.id,null)}>Cancel</button></>}
    </div>)}
  </section>;
}
