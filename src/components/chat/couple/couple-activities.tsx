"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useApp } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { localDateString } from "@/lib/dates";
import type { DatePlan } from "@/types/app";

type Snapshot = {
  chosen:boolean; partnerChosen:boolean; mine: string | null; partnerPicked: boolean; matched: boolean; booked: string | null;
  surprises: { mine: boolean; hint: string; at: string; detail: string | null }[];
  protectedDay: string | null; workouts: number; journal: {day:string; body:string | null}[];
  highlights: { mine: boolean; text: string }[];
};
const ideas = ["Sunset walk", "Cook together", "Video-call picnic", "Photo scavenger hunt"];
const packs = {
  "Long distance": ["What ordinary part of your day would you love to share on a call?", "Which place should we show each other on our next video walk?", "What makes a goodbye feel easier?"],
  "Our story": ["Which tiny detail do you remember from our first meeting?", "When did you first feel at home with me?", "Which old photo should we recreate?"],
  "Future plans": ["What tradition should we start this year?", "What would a perfect slow Sunday look like?", "Which skill would you like us to learn together?"],
};
const card = "grid gap-3 rounded-3xl border bg-card p-5";
export function CoupleActivities({ chat, plans, memories, onBooked }: {
  chat: string; plans: DatePlan[]; memories: { id:string; caption:string; body:string; saved_at:string }[]; onBooked: () => Promise<void>;
}) {
  const { supabase } = useApp();
  const [month, setMonth] = useState(() => localDateString().slice(0,7));
  const [interest,setInterest] = useState("Coffee shops");
  const [pack,setPack] = useState<keyof typeof packs>("Long distance");
  const [prompt,setPrompt] = useState(0);
  const [state, setState] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const run = useCallback(async (action = "read", args: Record<string,string> = {}) => {
    const seq = ++sequence.current;
    try {
      const { data, error } = await supabase.rpc("couple_activities", { p_chat: chat, p_month: month+"-01", p_action: action, ...args });
      if (error) throw new Error(error.message);
      if (seq === sequence.current) { setState(data as Snapshot); setError(""); }
      return true;
    } catch (e) {
      if (seq === sequence.current) setError(e instanceof Error ? e.message : "Could not load activities.");
      return false;
    }
  }, [chat, month, supabase]);
  const invalidate = useCallback(() => { sequence.current++; }, []);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) void run(); };
    refresh();
    const timer = setInterval(refresh, 15000);
    window.addEventListener("focus",refresh);
    return () => { invalidate(); clearInterval(timer); window.removeEventListener("focus",refresh); };
  }, [run, invalidate]);
  async function submit(e: FormEvent<HTMLFormElement>, action:string) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    const args: Record<string,string> = {};
    for (const [key, value] of values) args[key] = key === "p_when" ? new Date(String(value)).toISOString() : String(value);
    setBusy(true);
    try {
      if (await run(action,args)) {
        form.reset();
        if (action === "book") await onBooked();
      }
    } catch { setError("Saved. Reopen Our Space to refresh your plans."); }
    finally { setBusy(false); }
  }
  return <div className="grid gap-4">
    {error && <p role="alert">{error}</p>}
    <section className={card}><h2 className="text-xl font-semibold">Your partner space</h2>
      <p>{state?.chosen && state.partnerChosen ? "You both chose this partnership." : state?.chosen ? "Waiting for your partner to choose you too." :
        state?.partnerChosen ? "Your partner chose you. Confirm to pair this space." : "Each person can choose one partner. Choosing here replaces your previous selection."}</p>
      {state && <form onSubmit={e=>void submit(e,state.chosen ? "unchoose_partner" : "choose_partner")}><Button disabled={busy} type="submit" variant="outline">{state.chosen ? "Remove my selection" : "Choose this partner"}</Button></form>}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Pick Together</h2>
      <p>Each week, each of you gets one private pick. Choose the same date to plan it together.</p>
      {!state ? <p>Waiting for your picks…</p> : !state.mine ? <form className="grid gap-3" onSubmit={e=>void submit(e,"pick")}>
        <select className="rounded-xl border bg-background p-3" name="p_text" aria-label="Your private pick">{ideas.map(i=><option key={i}>{i}</option>)}</select>
        <Button type="submit" disabled={busy}>Lock in my pick</Button></form> :
        <p>{state.matched ? "You both picked " + state.mine + "!" : state.partnerPicked ? "Different picks this week. Try again next Monday." : "Your pick is in. Waiting for your partner."}</p>}
      {state?.matched && (state.booked ? <p>Added to your date plans.</p> : <form className="grid gap-2" onSubmit={e=>void submit(e,"book")}>
        <label>When <Input type="datetime-local" name="p_when" required /></label><Button type="submit" disabled={busy}>Add to our plans</Button></form>)}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Surprise date</h2>
      {state?.surprises.map(s=><div className="rounded-xl border p-3" key={String(s.mine)}><strong>{s.mine ? "Your surprise" : "From your partner"}</strong>
        <p>{s.hint}</p><p>{s.detail ?? "Sealed until the reveal"}</p><small>{new Date(s.at).toLocaleString()}</small></div>)}
      <form className="grid gap-2" onSubmit={e=>void submit(e,"surprise")}>
        <label>Hint for your partner<Input name="p_hint" maxLength={160} required placeholder="Wear something warm" /></label>
        <label>Secret plan<Input name="p_text" maxLength={500} required /></label>
        <label>Reveal at<Input name="p_when" type="datetime-local" required /></label>
        <Button type="submit" disabled={!state || busy}>{state?.surprises.some(s=>s.mine) ? "Replace my surprise" : "Seal surprise"}</Button>
      </form>
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Discover a date</h2>
      <label>What sounds good?<select className="block rounded-xl border bg-background p-2" value={interest} onChange={e=>setInterest(e.target.value)}>
        {["Coffee shops","Live music","Art galleries","Walking trails","Long-distance date"].map(i=><option key={i}>{i}</option>)}</select></label>
      {interest === "Long-distance date" ? <p>Each pick three photos from your week. Take turns telling the story behind one on a video call.</p> :
        <a className="text-primary underline" href={"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(interest+" near me")} target="_blank" rel="noopener noreferrer">Find nearby {interest.toLowerCase()} on Maps</a>}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Question packs</h2>
      <select className="rounded-xl border bg-background p-2" aria-label="Question pack" value={pack} onChange={e=>{setPack(e.target.value as keyof typeof packs);setPrompt(0);}}>
        {Object.keys(packs).map(k=><option key={k}>{k}</option>)}</select>
      <p>{packs[pack][prompt]}</p><Button variant="outline" onClick={()=>setPrompt((prompt+1)%packs[pack].length)}>Next question</Button>
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Streak protection</h2><p>Restore yesterday once per calendar month if you both messaged the day before.</p>
      <form onSubmit={e=>void submit(e,"protect")}><input type="hidden" name="p_text" value={Intl.DateTimeFormat().resolvedOptions().timeZone}/>
      <Button type="submit" disabled={!state || busy}>Protect yesterday</Button></form>
      {state?.protectedDay && <p>Last protected day · {state.protectedDay}</p>}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Move together</h2>
      <p>Work toward four active days together this week. Each partner can log one workout a day.</p>
      {state && <progress aria-label="Weekly workouts" value={state.workouts} max={4} />}
      <form onSubmit={e=>void submit(e,"workout")}><Button type="submit" disabled={!state || busy}>Log today’s workout</Button></form>
      {state && <p>{state.workouts} workouts this week</p>}
    </section>
    <section className={card}><h2 className="text-xl font-semibold">Our monthly recap</h2>
      <label>Month<Input type="month" value={month} onChange={e=>{if(e.target.value){setState(null);setMonth(e.target.value);}}} /></label>
      {plans.filter(p=>localDateString(new Date(p.starts_at)).startsWith(month)).map(p=><p key={p.id}>Date plan · {p.title}</p>)}
      {memories.filter(m=>localDateString(new Date(m.saved_at)).startsWith(month)).map(m=><a key={m.id} className="underline" href={'/chat/'+chat+'?m='+m.id}>{m.caption || m.body || "Saved memory"}</a>)}
      {state?.journal.map((entry,i)=><p key={i}>{entry.day} · {entry.body || "Photo journal entry"}</p>)}
      {state?.highlights.map(h=><p key={String(h.mine)}><strong>{h.mine ? "You" : "Your partner"}</strong> · {h.text}</p>)}
      <form className="grid gap-2" onSubmit={e=>void submit(e,"highlight")}><label>Your favorite moment this month<Input name="p_text" maxLength={400} required /></label>
        <Button type="submit" disabled={!state || busy}>Save my highlight</Button></form>
    </section>
  </div>;
}
