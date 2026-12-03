import { cookies } from "next/headers";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { getAccess } from "@/lib/access";
import { PARTNER_INVITE_COOKIE } from "@/lib/partner-invite";
import { respondToPartnerInvite } from "./actions";

export default async function AcceptInvite({ searchParams }: PageProps<"/join/accept">) {
  const { status } = await searchParams;
  const [jar, access] = await Promise.all([cookies(), getAccess()]);
  const active = access?.is_active;
  const hasInvite = jar.has(PARTNER_INVITE_COOKIE);

  return (
    <main id="main" className="grid min-h-dvh place-items-center bg-grouped p-5">
      <section className="grid w-full max-w-md gap-4 rounded-3xl border bg-card p-6">
        <h1 className="text-2xl font-semibold">Your Loveline invitation</h1>
        {status === "sent" ? <p>Your chat request was sent. Your partner can accept it from their inbox.</p>
          : status === "closed" ? <p>This chat request is closed.</p>
          : status === "unavailable" ? <p>Use the account that was invited, or ask your partner for a fresh link.</p>
          : !hasInvite ? <p>Open the invite link your partner shared to get started.</p>
          : active ? <p>Send a chat request to the person who invited you. They can accept it from their inbox.</p>
          : <p>Create an account or sign in with the email your partner invited.</p>}
        {hasInvite && active ? (
          <form action={respondToPartnerInvite} className="flex flex-wrap gap-2">
            <Button type="submit" name="decision" value="accept">Send chat request</Button>
            <Button type="submit" name="decision" value="later" variant="outline">Skip for now</Button>
          </form>
        ) : hasInvite ? (
          <div className="flex flex-wrap gap-2">
            <Button asChild><Link href="/signup">Create account</Link></Button>
            <Button asChild variant="outline"><Link href="/login">Log in</Link></Button>
          </div>
        ) : <Button asChild><Link href="/chat">Open Loveline</Link></Button>}
        {active && status === "unavailable" && <SignOutButton variant="ghost" size="sm" />}
      </section>
    </main>
  );
}
