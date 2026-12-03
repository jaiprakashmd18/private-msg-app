"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ChooseName() {
  const { access, supabase } = useApp();
  const [name,setName] = useState(access.display_name);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const router = useRouter();
  return <main className="grid min-h-dvh place-items-center p-5">
    <form className="grid w-full max-w-sm gap-4 rounded-3xl border bg-card p-6" onSubmit={async e=>{
      e.preventDefault();
      if (!name.trim() || busy) return;
      setBusy(true);
      try {
        const result = await supabase.rpc("confirm_display_name",{p_name:name.trim()});
        if (result.error) throw result.error;
        router.refresh();
      } catch { setError("Couldn’t save your name. Please try again."); }
      finally { setBusy(false); }
    }}>
      <h1 className="text-2xl font-bold">What should people call you?</h1>
      <label>Your display name<Input autoComplete="nickname" required maxLength={60} value={name} onChange={e=>setName(e.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
      <Button disabled={busy || !name.trim()} type="submit">Save and continue</Button>
    </form>
  </main>;
}
