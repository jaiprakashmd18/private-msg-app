"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { BeforeInstallPromptEvent } from "@/lib/pwa-client";

export const INSTALL_PROMPT_EVENT = "app:install-prompt";

/** Registers the service worker and keeps the browser's install prompt for later. */
function subscribeNetwork(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function ServiceWorker() {
  const offline = useSyncExternalStore(subscribeNetwork, () => !navigator.onLine, () => false);
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
    }
    const onPrompt = (e: Event) => {
      e.preventDefault();
      window.__installPrompt = e as BeforeInstallPromptEvent;
      window.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
    };
    const onInstalled = () => {
      window.__installPrompt = null;
      window.dispatchEvent(new Event(INSTALL_PROMPT_EVENT));
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  if (!offline || !location.pathname.startsWith("/chat")) return null;
  return <button type="button" className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-primary px-4 py-2 text-sm text-primary-foreground"
    onClick={() => window.location.reload()}>Offline · View saved chats</button>;
}
