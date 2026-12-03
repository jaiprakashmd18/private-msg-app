"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { COACH_IDEAS, REPLY_EXAMPLES } from "@/lib/reply-coach";

export function ReplyCoach() {
  const [mode, setMode] = useState<"ideas" | "replies">("ideas");
  const [idea, setIdea] = useState<keyof typeof COACH_IDEAS>("distance");
  const [example, setExample] = useState<keyof typeof REPLY_EXAMPLES>("missed_call");
  const [draft, setDraft] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    setError("");
    setDraft(null);
    try {
      const response = await fetch("/api/reply-coach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "ideas" ? { idea } : { example }),
      });
      const result = await response.json();
      if (response.ok && typeof result.draft === "string") {
        setDraft(result.draft);
        setRemaining(result.remaining);
      } else {
        setError(result.error?.message ?? "Couldn’t draft a reply.");
      }
    } catch {
      setError("Couldn’t connect. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-5 rounded-3xl border bg-card p-5 sm:p-7">
        <p className="text-sm text-muted-foreground">Choose a scenario to send to Gemini. Your conversations stay private.</p>
        <div role="group" aria-label="What would you like help with?" className="flex flex-wrap gap-2">
          {(["ideas", "replies"] as const).map(option => (
            <Button key={option} disabled={busy} aria-pressed={mode === option}
              variant={mode === option ? "default" : "outline"}
              onClick={() => { if (option !== mode) { setMode(option); setDraft(null); setError(""); } }}>
              {option === "ideas" ? "Relationship ideas" : "Reply drafts"}
            </Button>
          ))}
        </div>
        {mode === "ideas" ? <label className="grid gap-2 text-sm">
          What would you like to do?
          <select className="rounded-xl border bg-background p-3" value={idea} disabled={busy}
            onChange={event => { setIdea(event.target.value as keyof typeof COACH_IDEAS); setDraft(null); setError(""); }}>
            {Object.entries(COACH_IDEAS).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
          </select>
        </label> : <>
        <label className="grid gap-1 text-sm">
          Example conversation
          <select value={example} disabled={busy} className="rounded-xl border bg-background p-2"
            onChange={event => { setExample(event.target.value as keyof typeof REPLY_EXAMPLES); setDraft(null); setError(""); }}>
            {Object.entries(REPLY_EXAMPLES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <p className="rounded-xl bg-muted p-3 text-sm">{REPLY_EXAMPLES[example].message}</p>
        </>}
        <Button disabled={busy || remaining === 0} onClick={() => void generate()}>{busy && <Spinner />} {mode === "ideas" ? "Get an idea" : "Draft a reply"}</Button>
        <details className="rounded-xl border p-3 text-sm">
          <summary className="cursor-pointer font-medium">See a ready-made {mode === "ideas" ? "idea" : "reply"}</summary>
          <p className="mt-2">{mode === "ideas" ? COACH_IDEAS[idea].starter : REPLY_EXAMPLES[example].starter}</p>
        </details>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {draft !== null && (
          <label className="grid gap-1 text-sm">
            {mode === "ideas" ? "Your idea" : "Your reply draft"}
            <textarea value={draft} onChange={event => setDraft(event.target.value)} rows={4}
              className="w-full rounded-xl border bg-background p-3" />
          </label>
        )}
        {remaining !== undefined && <p className="text-xs text-muted-foreground">{remaining} requests left this month</p>}
    </section>
  );
}
