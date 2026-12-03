import { expect, it } from "vitest";
import { accountEmailError } from "@/lib/account-email-error";

it("distinguishes disabled signup from email rate limits", () => {
  expect(accountEmailError({ code: "signup_disabled", status: 422 }, true)).toMatch(/Email sign-up is currently unavailable/);
  expect(accountEmailError({ code: "over_email_send_rate_limit", status: 422 }, true)).toMatch(/Too many emails/);
  expect(accountEmailError({ code: "email_address_not_authorized", status: 403 }, true)).toMatch(/can’t send email/);
});

it("preserves a generic response for existing sign-ups and unknown recovery accounts", () => {
  expect(accountEmailError({ code: "user_already_exists", status: 422 }, true)).toBeNull();
  expect(accountEmailError({ code: "user_not_found", status: 404 }, false)).toBeNull();
  expect(accountEmailError({ status: 500 }, false)).toMatch(/Could not send/);
});
