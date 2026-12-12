import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// The header's sign-in control (#87) against the mock API's /api/auth/* (forwarded by proxy.ts, as Traefik does in
// production). No identity provider: the sign-in link itself is only checked, not followed.
test("signed out: a sign-in link back to this page; signed in: sign out ends it", async ({ page, context }) => {
  await page.goto("/course/00105");
  const signIn = page.getByRole("link", { name: "Sign in" });
  await expect(signIn).toHaveAttribute("href", "/api/auth/login?return_to=%2Fcourse%2F00105");

  await context.addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
  await page.goto("/da");
  const signOut = page.getByRole("button", { name: "Log ud" });
  await expect(signOut).toHaveAttribute("title", "Logget ind som Ada");
  await expect(page.getByRole("link", { name: "Konto" })).toHaveAttribute("href", "/da/account");
  await signOut.click();
  await expect(page).toHaveURL(`http://localhost:${PORTS.web}/`);
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
});

test("/connect: signed out, With my plans starts with signing in; signed in with an agent, it says so", async ({ page, context }) => {
  await page.goto("/connect");
  await expect(page.getByRole("radio", { name: "With my plans" })).toBeChecked();
  const signIn = page.getByRole("link", { name: "Sign in on this site first. That sets up your account." }).first();
  await expect(signIn).toHaveAttribute("href", "/api/auth/login?return_to=%2Fconnect");

  const url = `http://localhost:${PORTS.web}`;
  await context.addCookies([{ name: "dtuca_session", value: "mock", url }, { name: "mock_agent", value: "1", url }]);
  await page.reload();
  await expect(page.getByText("Your AI is connected to your account.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in on this site first. That sets up your account." })).toHaveCount(0);
});

test("no sign-in control when the api has no web sign-in", async ({ page }) => {
  await page.goto(`http://localhost:${PORTS.strayWeb}/`); // this mock answers every /api/ path with a 404
  await expect(page.getByRole("link", { name: "Connect your AI" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveCount(0);
});
