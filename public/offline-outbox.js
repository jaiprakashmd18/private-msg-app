// Shared by the cached offline reader and the signed-in chat client.
const prefix = "loveline:outbox:";
function session(user) {
  const token = document.cookie.split("; ").find(c => c.startsWith("offline_session="))?.slice(16);
  if (!token || token.split(".")[0] !== user || document.cookie.split("; ").includes("app_lock=1") ||
      localStorage.getItem("app-lock:v1:" + user)) return null;
  return token;
}
function key(token, id) { return prefix + token + ":" + id; }
function changed() { window.dispatchEvent(new Event("loveline-outbox")); }
export function queued(user) {
  const token = session(user);
  if (!token) return [];
  return Object.keys(localStorage).filter(k => k.startsWith(prefix + token + ":"))
    .map(k => JSON.parse(localStorage.getItem(k))).sort((a,b) => a.order-b.order || a.id.localeCompare(b.id));
}
export function enqueue(user, chat, body, attemptedId) {
  const token = session(user);
  if (!token) throw new Error("Unlock and open this chat online before saving offline messages.");
  body = body.trim();
  if (!body || body.length > 4000) throw new Error("Enter up to 4,000 characters.");
  const rows = queued(user);
  const row = { id: attemptedId || crypto.randomUUID(), chat, body, order: Math.max(Date.now(), (rows.at(-1)?.order || 0)+1), state: attemptedId ? "sending" : "waiting" };
  localStorage.setItem(key(token,row.id), JSON.stringify(row));
  changed();
}
export async function revise(user,id,body) {
  const token = session(user);
  if (!token) return;
  await navigator.locks.request(prefix + token, () => {
    if (session(user) !== token) return;
    const k = key(token,id);
    const row = JSON.parse(localStorage.getItem(k) || "null");
    if (!row || row.state === "sending") return;
    if (body === null) localStorage.removeItem(k);
    else if (body.trim() && body.trim().length <= 4000) {
      row.body = body.trim(); row.state = "waiting"; localStorage.setItem(k, JSON.stringify(row));
    }
    changed();
  });
}
export async function flush(user, deliver) {
  const token = session(user);
  if (!token || !navigator.onLine || !queued(user).length) return;
  await navigator.locks.request(prefix + token, { ifAvailable: true }, async lock => {
    if (!lock) return;
    const blocked = new Set();
    for (const row of queued(user)) {
      if (session(user) !== token || !navigator.onLine) return;
      if (row.state === "failed") blocked.add(row.chat);
      if (blocked.has(row.chat)) continue;
      const k = key(token,row.id);
      row.state = "sending"; localStorage.setItem(k, JSON.stringify(row)); changed();
      try {
        await deliver(row);
        localStorage.removeItem(k);
      } catch (error) {
        // An uncertain network result is retried with exactly the same client ID.
        if (!["42501","22023","22001","P0001"].includes(error?.code)) return;
        if (session(user) !== token) return;
        row.state = "failed"; localStorage.setItem(k,JSON.stringify(row)); blocked.add(row.chat);
      }
      changed();
    }
  });
}
