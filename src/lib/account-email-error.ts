export function accountEmailError(
  error: { code?: string; status?: number },
  signup: boolean,
): string | null {
  if (error.status === 429 || error.code === "over_email_send_rate_limit") {
    return "Too many emails requested. Wait a few minutes, then try again.";
  }
  if (error.code === "email_address_not_authorized") {
    return "Loveline can’t send email to this address right now. Contact support.";
  }
  if (signup && (error.code === "signup_disabled" || error.code === "email_provider_disabled")) {
    return "Email sign-up is currently unavailable. Try Continue with Google on the sign-in page.";
  }
  if (signup && (error.code === "user_already_exists" || error.code === "email_exists")) {
    return null;
  }
  if (!signup && error.status && error.status < 500) return null;
  return signup
    ? "Could not create your account. Try again later or contact support."
    : "Could not send a reset link. Try again later.";
}
