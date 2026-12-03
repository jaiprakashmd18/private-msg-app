import type { UiMessage } from "@/types/app";

// The offline reader uses these same storage and cookie names (public/offline.html).
const prefix = "loveline:offline:";
const ownerKey = prefix + "session";

export function clearOfflineChats() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) || key.startsWith("loveline:outbox:")) localStorage.removeItem(key);
    }
  } catch { /* Browser storage can be disabled. */ }
}

export function forgetOfflineChat(id: string) {
  try { localStorage.removeItem(prefix + id); } catch { /* Storage unavailable. */ }
}

export function pruneOfflineChats(ids: Set<string>) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(prefix) && key !== ownerKey && !ids.has(key.slice(prefix.length))) localStorage.removeItem(key);
    }
  } catch { /* Storage unavailable. */ }
}

export function saveOfflineChat(user: string, id: string, title: string, messages: UiMessage[], nameOf: (id: string | null) => string, writable = false) {
  try {
    const session = document.cookie.split("; ").find(c => c.startsWith("offline_session="))?.slice(16);
    if (!session?.startsWith(user + ".") || document.cookie.split("; ").includes("app_lock=1") || localStorage.getItem("app-lock:v1:" + user)) return;
    if (localStorage.getItem(ownerKey) !== session) {
      clearOfflineChats();
      localStorage.setItem(ownerKey, session);
    }
    const rows = messages.filter(m => m.conversation_id === id && !m.local_status && !m.deleted_at &&
      !m.system_event && m.body && !m.attachments?.some(a => a.view_once)).slice(-50)
      .map(m => ({ who: nameOf(m.sender_id), text: m.body.slice(0, 2000), at: m.created_at }));
    const key = prefix + id;
    const entries = Object.keys(localStorage).filter(k => k.startsWith(prefix) && k !== ownerKey && k !== key)
      .map(k => ({ k, time: Number(JSON.parse(localStorage.getItem(k) || "{}").time) }))
      .sort((a, b) => b.time - a.time);
    for (const { k } of entries.slice(11)) localStorage.removeItem(k);
    localStorage.setItem(key, JSON.stringify({ title, writable, time: Date.now(), rows }));
  } catch { /* Quota or privacy settings must never interrupt the online chat. */ }
}
