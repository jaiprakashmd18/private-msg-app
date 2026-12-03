"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AnnouncementForm() {
  const [busy,setBusy] = useState(false);
  const [status,setStatus] = useState("");
  const id = useRef("");
  async function send(form?: HTMLFormElement) {
    setBusy(true);
    try {
      const values = form && new FormData(form);
      id.current ||= crypto.randomUUID();
      const payload = values ? {id:id.current,title:values.get("title"),body:values.get("body"),expires:new Date(String(values.get("expires"))).toISOString()} : {retry:true};
      const response = await fetch("/api/admin/announcements",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Could not publish.");
      if(form) { form.reset(); id.current=""; }
      setStatus((form ? "Announcement published. " : "") + result.message);
    } catch(e) { setStatus(e instanceof Error ? e.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-xl border bg-card p-5"><h2 className="text-lg font-semibold">Member announcements</h2>
    <p className="text-sm">Publish a banner for active members and email their verified addresses. Include the time zone for maintenance times.</p>
    <form className="grid gap-3" onSubmit={e=>{e.preventDefault();void send(e.currentTarget);}}>
      <label>Title<Input name="title" required maxLength={100} placeholder="Scheduled maintenance" /></label>
      <label>Message<textarea name="body" required maxLength={1200} className="block w-full rounded-xl border bg-background p-3" /></label>
      <label>Show until (your local time)<Input name="expires" type="datetime-local" required /></label>
      <Button type="submit" disabled={busy}>Publish and email members</Button>
    </form><Button variant="outline" disabled={busy} onClick={()=>void send()}>Retry queued emails</Button>
    <p role="status">{status}</p></section>;
}
