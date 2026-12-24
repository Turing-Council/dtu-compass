import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// Sign-in in the header's menu (#87) against the mock API's /api/auth/* (forwarded by proxy.ts, as Traefik does in
// production). No identity provider: the sign-in link itself is only checked, not followed.
test("signed out: a sign-in link back to this page; signed in: sign out ends it", async ({ page, context }) => {
  await page.goto("/course/00105");
  const menu = page.getByRole("banner").getByRole("button", { name: "Menu" });
  const signIn = page.getByRole("menuitem", { name: /^Sign in/ });
  await menu.click();
  await expect(signIn).toHaveAttribute("href", "/api/auth/login?return_to=%2Fcourse%2F00105");

  await context.addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);
  await page.goto("/da");
  await page.getByRole("button", { name: /^Konto, Ada/ }).click(); // its name says who is signed in
  await expect(page.getByRole("menuitem", { name: "Konto" })).toHaveAttribute("href", "/da/account");
  await page.getByRole("menuitem", { name: "Log ud" }).click();
  await expect(page).toHaveURL(`http://localhost:${PORTS.web}/`);
  await menu.click();
  await expect(signIn).toBeVisible();
});

test("/connect: signed out, With my plans starts with signing in; signed in with an agent, it says so", async ({ page, context }) => {
  await page.goto("/connect");
  await expect(page.getByText("Sign in on this site first")).toHaveCount(0); // course data only needs no account
  await page.getByRole("link", { name: "With my plans" }).click();
  await expect(page).toHaveURL(/\/connect\?access=plans$/);
  await expect(page.getByText("Sign in on this site first")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fconnect%3Faccess%3Dplans");

  const url = `http://localhost:${PORTS.web}`;
  await context.addCookies([{ name: "dtuca_session", value: "mock", url }, { name: "mock_agent", value: "1", url }]);
  await page.reload();
  await expect(page.getByText("Your AI is connected to your account.")).toBeVisible();
  await expect(page.getByText("Sign in on this site first")).toHaveCount(0);
});

test("no sign-in control when the api has no web sign-in", async ({ page }) => {
  await page.goto(`http://localhost:${PORTS.strayWeb}/`); // this mock answers every /api/ path with a 404
  await page.getByRole("banner").getByRole("button", { name: "Menu" }).click();
  await expect(page.getByRole("menuitem", { name: /^Theme/ })).toBeVisible(); // the rest of the menu is there
  await expect(page.getByRole("menuitem", { name: /^Sign in/ })).toHaveCount(0);
});
