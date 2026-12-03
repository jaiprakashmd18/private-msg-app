"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";

type Notice = { id:string; title:string; body:string; expires_at:string };
export function ServiceAnnouncements() {
  const {supabase} = useApp();
  const [items,setItems] = useState<Notice[]>([]);
  const [hidden,setHidden] = useState<string[]>([]);
  useEffect(()=>{
    let active=true;
    async function refresh() {
      if(document.hidden) return;
      const {data} = await supabase.from("service_announcements").select("id,title,body,expires_at").order("created_at",{ascending:false});
      if(active) setItems(previous=>(data ?? previous).filter(n=>Date.parse(n.expires_at)>Date.now()));
    }
    void refresh();
    const timer=setInterval(refresh,30000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",refresh);};
  },[supabase]);
  const notice=items.find(n=>!hidden.includes(n.id));
  if(!notice) return null;
  return <aside aria-label="Loveline announcement" role="status" className="fixed inset-x-3 top-[max(1rem,env(safe-area-inset-top))] z-50 mx-auto max-h-[45dvh] max-w-lg overflow-auto rounded-2xl border bg-card p-4 shadow-lg">
    <button type="button" className="float-right p-2 text-sm text-primary" onClick={()=>setHidden([...hidden,notice.id])}>Dismiss</button>
    <strong>{notice.title}</strong><p className="whitespace-pre-wrap break-words text-sm">{notice.body}</p></aside>;
}
