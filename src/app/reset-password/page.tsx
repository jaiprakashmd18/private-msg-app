import { SetPasswordForm } from "@/components/auth/set-password-form";
import { requireActiveUser } from "@/lib/access";

export default async function ResetPasswordPage() {
  const access = await requireActiveUser();
  return <main id="main" className="grid min-h-dvh place-items-center bg-grouped p-5">
    <section className="w-full max-w-md">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      <SetPasswordForm email={access.email} />
    </section>
  </main>;
}
