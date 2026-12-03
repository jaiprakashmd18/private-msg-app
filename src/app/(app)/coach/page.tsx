import Link from "next/link";
import { ReplyCoach } from "@/components/chat/couple/reply-coach";
import { requireActiveUser } from "@/lib/access";

export const metadata = { title: "Loveline Coach" };

export default async function CoachPage() {
  const access = await requireActiveUser();
  return (
    <main id="main" className="min-h-dvh bg-grouped px-4 pb-12 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="mx-auto grid max-w-xl gap-5">
        <Link href="/chat" className="w-fit py-2 text-primary">← Messages</Link>
        <h1 className="text-3xl font-bold">Loveline Coach</h1>
        {access.is_plus ? <ReplyCoach /> : <div className="grid gap-3">
          <p>Get relationship ideas and reply drafts with Loveline Plus.</p>
          <Link href="/settings#plus" className="text-primary underline">View Loveline Plus</Link>
        </div>}
      </div>
    </main>
  );
}
