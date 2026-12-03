"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { prepareImage } from "@/lib/media";

type Card = { mine: boolean; caption: string; photo: string };
const today = () => new Date().toISOString().slice(0, 10);

export function OpenTogether({ chat }: { chat: string }) {
  const { supabase } = useApp();
  const [day, setDay] = useState(today);
  const [cards, setCards] = useState<Card[]>([]);
  const [caption, setCaption] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => {
    let live = true;
    void supabase.rpc("together_cards", { p_chat: chat, p_day: day }).then(result => {
      if (!live) return;
      if (result.error) { setCards([]); setError("Could not load your cards."); }
      else { setCards(result.data ?? []); setError(""); }
    });
    return () => { live = false; };
  }, [chat, day, revision, supabase]);
  useEffect(() => {
    if (cards.length !== 1) return;
    const timer = setInterval(() => { if (!document.hidden) reload(); }, 10000);
    return () => clearInterval(timer);
  }, [cards.length, reload]);

  async function submit() {
    if (!file || busy) return;
    setBusy(true); setError("");
    try {
      const image = await prepareImage(file);
      if (image.previewUrl) URL.revokeObjectURL(image.previewUrl);
      if (!image.thumb) throw new Error("Choose a JPG, PNG or WebP photo.");
      const photo = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(",")[1]!);
        reader.onerror = () => reject(new Error("Could not read that photo."));
        reader.readAsDataURL(image.thumb!);
      });
      const result = await supabase.rpc("submit_together_card", { p_chat: chat, p_day: day, p_caption: caption, p_photo: photo });
      if (result.error) throw new Error(result.error.message);
      setCaption(""); setFile(null); reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not save your card."); }
    finally { setBusy(false); }
  }
  return <section className="grid gap-3 rounded-3xl border bg-card p-5">
    <h2 className="text-xl font-semibold">Open Together</h2>
    <label>Card date (UTC) <input type="date" value={day} max={today()} disabled={busy} onChange={e => {
      if (e.target.value) { setDay(e.target.value); setCards([]); }
    }} /></label>
    {!cards.some(card => card.mine) && (day === today() || cards.length === 1) && <>
      <p>Show me something you wish I’d been there for. Both cards open when you’ve each shared a photo and a line.</p>
      <input aria-label="Your photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files?.[0] ?? null)} />
      <textarea className="rounded-lg border bg-background p-2" aria-label="Your line" value={caption} maxLength={300} onChange={e => setCaption(e.target.value)} />
      <Button disabled={busy || !file || !caption.trim()} onClick={submit}>{busy ? "Saving…" : "Seal my card"}</Button>
    </>}
    {cards.length === 1 && <p>{cards[0]?.mine ? "Your card is sealed. Waiting for your partner." : "Your partner left you a sealed card."}</p>}
    {!cards.length && day !== today() && <p>No cards to open for this day.</p>}
    {cards.length === 2 && cards.map(card => <figure key={String(card.mine)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- JPEG returned only after both contributions */}
      <img className="max-h-72 rounded-xl object-contain" alt={card.mine ? "Your photo" : "Your partner’s photo"} src={`data:image/jpeg;base64,${card.photo}`} />
      <figcaption>{card.mine ? "You" : "Your partner"} · {card.caption}</figcaption>
    </figure>)}
    {error && <p role="alert">{error} <button className="underline" onClick={reload}>Retry</button></p>}
  </section>;
}
