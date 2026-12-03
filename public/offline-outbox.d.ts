export interface QueuedText { id: string; chat: string; body: string; order: number; state: "waiting" | "sending" | "failed" }
export function queued(user: string): QueuedText[];
export function enqueue(user: string, chat: string, body: string, attemptedId?: string): void;
export function revise(user: string, id: string, body: string | null): Promise<void>;
export function flush(user: string, deliver: (row: QueuedText) => Promise<void>): Promise<void>;
