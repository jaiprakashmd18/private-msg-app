import { expect, test } from "@playwright/test";

test("validates sign-in, toggles the password, and opens the privacy notice", async ({ page }) => {
  await page.goto("/login");
  const submit = page.getByRole("button", { name: "Sign in", exact: true });
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: /valid email/i })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("tester@example.test");
  await submit.click();
  await expect(page.getByRole("alert").filter({ hasText: /enter your password/i })).toBeVisible();

  const password = page.locator("#login-password");
  await password.fill("test-password");
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("link", { name: "Privacy notice" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Privacy notice", exact: true })).toBeVisible();
});

test("protects signed-out pages and returns a generic OAuth refusal", async ({ page }) => {
  for (const path of ["/chat", "/settings", "/admin/users", "/admin/audit", "/admin/requests"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  await page.goto("/auth/callback?error=access_denied&error_description=not+authorized+by+the+provider");
  await expect(page).toHaveURL(/\/login\?error=not_authorized$/);
  await expect(page.getByRole("alert").filter({ hasText: /couldn’t sign in/i })).toBeVisible();
});

test("publishes the app manifest and favicon", async ({ page, request }) => {
  await page.goto("/login");
  const favicon = await page.locator('link[rel="icon"]').getAttribute("href");
  expect(favicon).toBeTruthy();
  expect((await request.get(favicon!)).ok()).toBe(true);
  const manifest = await request.get("/manifest.webmanifest");
  expect((await manifest.json()).start_url).toBe("/chat");
});

for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
  test(`sign-in fits at ${width}px in dark and light mode`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/login");
    for (const theme of ["dark", "light"]) {
      await page.evaluate((value) => localStorage.setItem("theme", value), theme);
      await page.reload();
      await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      expect(await page.locator("html").evaluate((html) => html.classList.contains("dark"))).toBe(theme === "dark");
    }
  });
}

test("shows the public homepage and lets visitors open public sign-up", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "A little space for two." })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "Get started" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole("heading", { name: "Create your Loveline account" })).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
});

test("partner invite continues to sign-up without exposing the token on login", async ({ page }) => {
  await page.goto("/join/919da5d7-7306-4f85-ae92-e6b04e2ae562");
  await expect(page).toHaveURL(/\/join\/accept$/);
  await page.getByRole("link", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  const cookie = (await page.context().cookies()).find(cookie => cookie.name === "loveline-partner-invite");
  expect(cookie?.httpOnly).toBe(true);
});
