"use client";

import { Check, ImagePlus, Palette, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useApp } from "@/components/app-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useSignedUrl } from "@/hooks/use-signed-url";
import { CHAT_THEMES, type SharedChatTheme } from "@/lib/chat-experience";
import { AVATARS_BUCKET } from "@/lib/constants";
import { removeAvatarFile, uploadAvatarFile } from "@/lib/data/chat";
import { setChatAppearance } from "@/lib/data/couple";
import { prepareWallpaper } from "@/lib/media";
import { cn } from "@/lib/utils";
import { BUBBLE_COLORS, type BubbleColor, type ChatAppearance } from "@/types/app";

const COLOR_NAMES: Record<BubbleColor, string> = {
  blue: "Blue",
  rose: "Rose",
  purple: "Purple",
  green: "Green",
  orange: "Orange",
  teal: "Teal",
  graphite: "Graphite",
};

/** Your own wallpaper and bubble colour for this chat (only you see them). */
export function AppearanceDialog({
  conversationId,
  appearance,
  open,
  onOpenChange,
  onChanged,
  sharedTheme,
  defaultIsDoomsday,
  sharedWallpaper,
  allowSharedTheme,
  onSharedChanged,
}: {
  conversationId: string;
  appearance: ChatAppearance;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: (next: ChatAppearance) => void;
  sharedWallpaper: string | null;
  defaultIsDoomsday: boolean;
  sharedTheme: SharedChatTheme | null;
  allowSharedTheme: boolean;
  onSharedChanged: () => Promise<void>;
}) {
  const { supabase, access, reportError } = useApp();
  const [busy, setBusy] = useState<"wallpaper" | "color" | "shared" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const wallpaper = allowSharedTheme ? sharedWallpaper : appearance.wallpaper_path;
  const { url: preview } = useSignedUrl(allowSharedTheme ? "chat-wallpapers" : AVATARS_BUCKET, wallpaper);
  // Saves always start from the latest look, so a quick colour change and
  // wallpaper change can't undo each other.
  const latest = useRef(appearance);
  useEffect(() => {
    latest.current = appearance;
  }, [appearance]);

  async function save(change: Partial<ChatAppearance>) {
    if (allowSharedTheme && change.wallpaper_path !== undefined) {
      const { error } = await supabase.rpc("set_shared_wallpaper", { p_chat: conversationId, p_path: change.wallpaper_path });
      if (error) throw error;
      await onSharedChanged();
      return;
    }
    const before = latest.current;
    const next = { ...before, ...change };
    await setChatAppearance(supabase, conversationId, next.wallpaper_path, next.bubble_color);
    latest.current = next;
    onChanged(next);
    if (before.wallpaper_path && before.wallpaper_path !== next.wallpaper_path) {
      await removeAvatarFile(supabase, before.wallpaper_path).catch(() => undefined);
    }
  }

  async function apply(change: Partial<ChatAppearance>, kind: "wallpaper" | "color") {
    setBusy(kind);
    try {
      await save(change);
    } catch (err) {
      reportError(err, "Could not change the look of this chat.");
    } finally {
      setBusy(null);
    }
  }

  async function pickWallpaper(file: File | undefined) {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setBusy("wallpaper");
    try {
      const blob = await prepareWallpaper(file);
      let path: string;
      if (allowSharedTheme) {
        path = [conversationId, access.user_id, crypto.randomUUID()+".jpg"].join("/");
        const { error } = await supabase.storage.from("chat-wallpapers").upload(path, blob, { contentType: "image/jpeg" });
        if (error) throw error;
      } else {
        path = await uploadAvatarFile(supabase, `users/${access.user_id}`, blob);
      }
      await save({ wallpaper_path: path });
      toast.success("Wallpaper set");
    } catch (err) {
      reportError(err, err instanceof Error && err.message.startsWith("Please") ? err.message : "Could not set the wallpaper.");
    } finally {
      setBusy(null);
    }
  }

  async function changeSharedTheme(theme: string | null) {
    setBusy("shared");
    try {
      const { error } = await supabase.rpc("set_shared_chat_theme", { p_chat: conversationId, p_theme: theme });
      if (error) throw error;
      await onSharedChanged();
    } catch (error) {
      reportError(error, "Could not change the shared chat theme.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Palette className="size-5" aria-hidden /> Chat look
          </DialogTitle>
          <DialogDescription>{allowSharedTheme ? "Either person can change the wallpaper for both of you." : "Choose your wallpaper and bubble colour."}</DialogDescription>
        </DialogHeader>

        {allowSharedTheme && <section className="grid gap-2">
          <h3 className="text-sm font-medium">Shared theme</h3>
          <p className="text-xs text-muted-foreground">Your shared wallpaper appears over the theme colours.</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(CHAT_THEMES).map(([id, name]) => (
              <Button key={id} size="sm" variant={sharedTheme === id ? "default" : "outline"}
                aria-pressed={sharedTheme === id} disabled={busy !== null} onClick={() => void changeSharedTheme(id)}>{name}</Button>
            ))}
            {defaultIsDoomsday && <p className="text-xs text-muted-foreground">Doomsday is the December default. Choose any theme to change it for both of you.</p>}
            {sharedTheme && <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void changeSharedTheme(null)}>Use default theme</Button>}
          </div>
        </section>}
        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Wallpaper</h3>
          <div className="flex items-center gap-3">
            <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-lg border bg-muted">
              {preview && (
                // eslint-disable-next-line @next/next/no-img-element -- signed URL of a private file
                <img src={preview} alt="Current wallpaper" className="size-full object-cover" />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Choose a wallpaper photo"
                onChange={(e) => void pickWallpaper(e.target.files?.[0])}
              />
              <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
                {busy === "wallpaper" ? <Spinner /> : <ImagePlus />} Choose photo
              </Button>
              {wallpaper && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => void apply({ wallpaper_path: null }, "wallpaper")}
                >
                  <Trash2 /> Remove
                </Button>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium">Your bubble colour</h3>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Bubble colour">
            {BUBBLE_COLORS.map((c) => {
              const selected = (appearance.bubble_color ?? "blue") === c;
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={COLOR_NAMES[c]}
                  title={COLOR_NAMES[c]}
                  disabled={busy !== null}
                  onClick={() => void apply({ bubble_color: c === "blue" ? null : c }, "color")}
                  className={cn(
                    `bubble-${c} grid size-10 place-items-center rounded-full bg-bubble-mine text-bubble-mine-foreground ring-offset-2 ring-offset-popover transition`,
                    selected && "ring-2 ring-primary",
                  )}
                >
                  {selected && <Check className="size-4" />}
                </button>
              );
            })}
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
