import type { SupabaseClient } from "@supabase/supabase-js";
import { ATTACHMENTS_BUCKET } from "@/lib/constants";
import { fetchMessage, sendMessage, uploadAttachment, type UploadedAttachment } from "./chat";
import { sendSticker } from "./couple";
import type { UiMessage } from "@/types/app";

export function canForward(message: UiMessage) {
  return !message.deleted_at && !message.system_event && !message.local_status &&
    !message.attachments?.some(file => file.view_once) &&
    Boolean(message.body || message.sticker || message.gif || message.attachments?.length);
}

export async function forwardMessage(db: SupabaseClient, user: string, sourceId: string, destination: string, clientId: string) {
  const source = await fetchMessage(db, sourceId);
  if (!source || !canForward(source)) throw new Error("This message is no longer available to forward.");
  if (source.sticker) return sendSticker(db, destination, clientId, { sticker: source.sticker, text: source.body });
  if (source.gif) {
    const gif = source.gif;
    return sendSticker(db, destination, clientId, { gif: {
      url: gif.url, id: gif.id ?? "", title: gif.title ?? "", width: gif.width ?? 0, height: gif.height ?? 0,
    } });
  }
  const attachments: UploadedAttachment[] = [];
  const bucket = db.storage.from(ATTACHMENTS_BUCKET);
  for (const item of source.attachments ?? []) {
    const { data, error } = await bucket.download(item.storage_path);
    if (error || !data) throw error ?? new Error("Could not read the attachment.");
    const thumb = item.thumb_path ? await bucket.download(item.thumb_path) : null;
    attachments.push(await uploadAttachment(db, destination, user, {
      file: new File([data], item.file_name, { type: item.mime_type }),
      thumb: thumb?.data ?? undefined, width: item.width ?? undefined, height: item.height ?? undefined,
      durationMs: item.duration_ms ?? undefined,
    }));
  }
  return sendMessage(db, { conversationId: destination, clientId, body: source.body, attachments });
}
