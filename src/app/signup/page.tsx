import Link from "next/link";
import { PublicAccountForm } from "@/components/auth/public-account-form";

export default function AccountPage() {
  return <main id="main" className="grid min-h-dvh place-items-center bg-grouped p-5">
    <section className="w-full max-w-md space-y-5 rounded-3xl border bg-card p-6">
      <h1 className="text-2xl font-semibold">Create your Loveline account</h1>
      <PublicAccountForm mode="signup" />
      <Link href="/login" className="text-sm underline">Back to sign in</Link>
    </section>
  </main>;
}
