import { expect, type Locator, type Page, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

// Hold to confirm (T12) on the account pages, signed in with the mock's session cookie. The destructive calls are
// answered here (page.route), never by the mock: its call log is shared with approvals.spec, which counts decide_approval.
const signIn = (page: Page) => page.context().addCookies([{ name: "dtuca_session", value: "mock", url: `http://localhost:${PORTS.web}` }]);

/** Answers `path` with `body` and records what the page sent. */
async function answer(page: Page, path: string, body: object, status = 200): Promise<unknown[]> {
  const sent: unknown[] = [];
  await page.route(`**${path}`, (r) => {
    sent.push(r.request().postDataJSON());
    return r.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
  return sent;
}

async function hold(page: Page, button: Locator, ms = 1500) {
  await button.hover();
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

const tokens = (page: Page) => page.locator("#tokens");
const revoke = (page: Page) => tokens(page).getByRole("button", { name: "Revoke Claude Code on my laptop" });

test("account: signed out, one button signs in and comes back", async ({ page }) => {
  await page.goto("/da/account");
  await expect(page.getByRole("heading", { name: "Log ind for at se din konto" })).toBeVisible();
  await expect(page.locator("main").getByRole("link", { name: "Log ind" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fda%2Faccount");
});

test("account: an api without sign-in has no account page", async ({ page }) => {
  await answer(page, "/api/auth/me", { code: "not_found" }, 404);
  await page.goto("/account");
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText("Account");
});

test("account: when it can't load it says so, and Try again loads it", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/v1/list_personal_tokens", { code: "internal" }, 500);
  await page.goto("/account");
  await expect(page.getByRole("alert").filter({ hasText: "We can’t load your account right now" })).toBeVisible();
  await page.unroute("**/api/v1/list_personal_tokens");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("textbox", { name: "Display name" })).toHaveValue("Ada");
  await expect(page.locator("#main")).toBeFocused(); // the button is gone: the focus is not lost
});

test("account: a name that is too long is said at the field and sent nowhere; a right one is saved alone", async ({ page }) => {
  await signIn(page);
  const sent = await answer(page, "/api/v1/update_display_name", { display_name_untrusted: "Grace", programme: "cse", start_term: "2024-autumn", locale: "en" });
  const rest = await answer(page, "/api/v1/update_me", {});
  await page.goto("/account");
  const name = page.getByRole("textbox", { name: "Display name" });
  await name.fill("a".repeat(81));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(name).toBeFocused();
  await expect(name).toHaveAccessibleDescription("This name is too long. Use at most 80 characters.");
  expect(sent).toEqual([]);
  await name.fill("Grace");
  await expect(name).toHaveAccessibleDescription("Shown in your menu, not in a link to a plan. You can leave it empty.");
  await name.press("Enter");
  await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();
  expect(sent).toEqual([{ display_name: "Grace" }]);
  await expect(page.getByRole("banner").getByRole("button", { name: /^Account, Grace/ })).toBeVisible(); // at once
  expect(rest).toEqual([]);
});

test("account: when saving fails the form says so above it and keeps what was typed", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/v1/update_display_name", { code: "internal" }, 500);
  await page.goto("/account");
  const name = page.getByRole("textbox", { name: "Display name" });
  await name.fill("Grace");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That didn’t save. Try again." })).toBeVisible();
  await expect(name).toHaveValue("Grace");
});

test("account: when the session ended, each part says so and leads to signing in, not to trying again", async ({ page }) => {
  await signIn(page);
  await page.goto("/account");
  await expect(revoke(page)).toBeVisible();
  await page.route(/\/api\/v1\/(update_display_name|list_personal_tokens|revoke_personal_token|create_personal_token)$/, (r) => r.fulfill({ status: 401, json: { code: "auth_required" } }));
  const said = page.getByRole("alert").filter({ hasText: "You are signed out." });
  await page.getByRole("textbox", { name: "Display name" }).fill("Grace");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(said).toHaveCount(1);
  await expect(said.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Faccount");
  await revoke(page).click();
  await page.getByRole("button", { name: "Revoke token" }).click();
  await expect(tokens(page).getByRole("alert")).toHaveText("You are signed out. Sign in again");
  await tokens(page).getByRole("button", { name: "New token" }).click();
  await expect(tokens(page).getByRole("alert")).toHaveText("You are signed out. Sign in again");
  await expect(page.getByRole("dialog")).toHaveCount(0); // no form to fill in for nothing
});

test("account: the language changes at once, on the account and in this browser; the theme in this browser", async ({ page }) => {
  await signIn(page);
  const sent = await answer(page, "/api/v1/update_me", {});
  await page.goto("/account");
  await page.getByRole("button", { name: "Theme: Same as device" }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("link", { name: "Switch to Danish" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Konto" })).toBeVisible();
  expect(sent).toEqual([{ locale: "da" }]);
  expect(await page.evaluate(() => [localStorage.getItem("locale"), localStorage.getItem("theme")])).toEqual(["da", "dark"]);
});

test("account: Revoke asks first, with the focus on the way out; a line then says it is done", async ({ page }) => {
  await signIn(page);
  const sent = await answer(page, "/api/v1/revoke_personal_token", {});
  await page.goto("/account");
  await revoke(page).click();
  const ask = page.getByRole("alertdialog", { name: "Revoke “Claude Code on my laptop”?" });
  await expect(ask.getByRole("button", { name: "Keep it" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(ask).toHaveCount(0);
  await expect(revoke(page)).toBeFocused();
  expect(sent).toEqual([]);
  await revoke(page).click();
  await ask.getByRole("button", { name: "Revoke token" }).click();
  await expect(tokens(page).getByText("Revoked. Claude Code on my laptop has no access any more.")).toBeVisible();
  await expect(tokens(page).getByRole("listitem")).toBeFocused();
  await expect(revoke(page)).toHaveCount(0);
  expect(sent).toEqual([{ token_id: "t1" }]);
});

test("account: when revoking fails the token stays and its row says so", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/v1/revoke_personal_token", { code: "internal" }, 500);
  await page.goto("/account");
  await revoke(page).click();
  await page.getByRole("button", { name: "Revoke token" }).click();
  await expect(tokens(page).getByRole("alert")).toHaveText("That didn’t work, try again");
  await expect(revoke(page)).toBeVisible();
});

test("account: a new token is shown once, in a window that only its own button closes", async ({ page }) => {
  await signIn(page);
  await page.goto("/account");
  await tokens(page).getByRole("button", { name: "New token" }).click();
  const form = page.getByRole("dialog", { name: "New token" });
  const name = form.getByRole("textbox", { name: "Name" });
  await expect(name).toBeFocused();
  await form.getByRole("button", { name: "Make token" }).click();
  await expect(name).toHaveAccessibleDescription("Give the token a name.");
  await name.fill("Codex");
  await form.getByRole("checkbox", { name: "Read my plans" }).uncheck();
  await form.getByRole("button", { name: "Make token" }).click();
  await expect(form.getByText("Choose at least one.")).toBeVisible();
  await form.getByRole("checkbox", { name: "Read my plans" }).check();
  await form.getByRole("button", { name: "Make token" }).click();
  const made = page.getByRole("dialog", { name: "Your new token" });
  await expect(made.locator("pre")).toHaveText("dtuca_pat_mock0123456789abcdefghijklmnopqrstuvwxyz");
  await expect(made.locator("pre")).toBeFocused();
  await expect(made.getByText("For “Codex”. It can read your plans. Keep it like a password.")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await expect(made).toBeVisible();
  await made.getByRole("button", { name: "I stored it" }).click();
  await expect(made).toHaveCount(0);
  await expect(tokens(page).getByRole("button", { name: "Revoke Codex" })).toBeFocused();
  await expect(page.getByText("dtuca_pat_mock")).toHaveCount(0);
});

test("account: an old sign-in is asked to sign in again before the form, and comes back to it", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/list_personal_tokens", async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...(await res.json()), signed_in_recently: false } });
  });
  await page.goto("/account");
  const add = tokens(page).getByRole("button", { name: "New token" });
  await add.click();
  const ask = page.getByRole("dialog", { name: "Sign in again to make a token" });
  await expect(ask.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?reauth=1&return_to=%2Faccount%23new-token");
  await ask.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toBeFocused();
  await page.unroute("**/api/v1/list_personal_tokens");
  // The way back opens the form. The server has the last word: it can still say the sign-in is too old by then.
  await answer(page, "/api/v1/create_personal_token", { code: "recent_sign_in_required" }, 403);
  await page.goto("/privacy");
  await page.goto("/account#new-token");
  const name = page.getByRole("dialog", { name: "New token" }).getByRole("textbox", { name: "Name" });
  await expect(name).toBeFocused();
  await name.fill("Codex");
  await name.press("Enter");
  await expect(ask).toBeVisible();
});

test("account: when the form for a token can't load, the page stays and the next press tries again", async ({ page }) => {
  await signIn(page);
  await page.goto("/account");
  const add = page.getByRole("button", { name: "New token" });
  await expect(add).toBeVisible();
  await page.waitForLoadState("networkidle");
  const chunks = "**/_next/static/chunks/**";
  await page.route(chunks, (r) => r.abort());
  await add.click();
  await expect(page.getByRole("alert").filter({ hasText: "This could not load" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Account");
  await page.unroute(chunks);
  await add.click();
  await expect(page.getByRole("dialog", { name: "New token" })).toBeVisible();
});

test("account: with ten tokens three are shown, and New token says why it is off", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/list_personal_tokens", async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    await r.fulfill({ response: res, json: { ...body, tokens: Array.from({ length: 10 }, (_, i) => ({ ...body.tokens[0], token_id: `t${i}`, name_untrusted: `Token ${i + 1}` })) } });
  });
  await page.goto("/account");
  await expect(tokens(page).getByRole("listitem")).toHaveCount(3);
  await tokens(page).getByRole("button", { name: "Show all 10" }).click();
  await expect(tokens(page).getByRole("listitem")).toHaveCount(10);
  await expect(tokens(page).getByRole("listitem").nth(3)).toBeFocused();
  const add = tokens(page).getByRole("button", { name: "New token" });
  await expect(add).toHaveAccessibleDescription("You have 10 tokens, the most you can have. Revoke one to make a new one.");
  await add.focus();
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("privacy: holding Enter on Delete my account deletes it with the same request", async ({ page }) => {
  await signIn(page);
  const sent = await answer(page, "/api/account/delete", { redirect_to: "/" });
  await page.goto("/privacy");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  const del = page.getByRole("button", { name: "Hold to delete my account" });
  await expect(del).toBeDisabled(); // the consent box first, then the hold
  await page.getByRole("checkbox", { name: /^I understand/ }).check();
  await del.focus();
  await page.keyboard.down("Enter");
  await page.waitForTimeout(1500);
  await page.keyboard.up("Enter");
  await expect(page).toHaveURL(`http://localhost:${PORTS.web}/#account-deleted`);
  await expect(page.getByText("Your account is deleted.").first()).toBeVisible();
  expect(sent).toEqual([{ anonymise_plan_ids: [] }]);
});

test("privacy: who deletes the account on a Danish page stays in Danish", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/account/delete", { redirect_to: `http://localhost:${PORTS.web}/` });
  await page.goto("/da/privacy");
  await page.getByRole("button", { name: "Slet", exact: true }).click();
  await page.getByRole("checkbox", { name: /^Jeg forstår/ }).check();
  await hold(page, page.getByRole("button", { name: "Hold for at slette min konto" }));
  await expect(page).toHaveURL(`http://localhost:${PORTS.web}/da#account-deleted`);
  await expect(page.getByText("Din konto er slettet.").first()).toBeVisible();
});

test("privacy: signed out, one link signs in and comes back to Your account", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("link", { name: "Download or delete your data" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fprivacy%23your-account");
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
});

test("privacy: every plan goes with the account, a shared one too; an old sign-in asks for a new one", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/get_me", async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    body.plans = body.plans.map((p: object) => ({ ...p, visibility: "public" }));
    await r.fulfill({ response: res, json: body });
  });
  const sent = await answer(page, "/api/account/delete", { code: "reauth_required" }, 403);
  await page.goto("/privacy");
  await expect(page.getByRole("link", { name: "Download", exact: true })).toHaveAttribute("href", "/api/account/export");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("checkbox")).toHaveCount(1); // nothing to keep online
  await page.getByRole("checkbox", { name: /^I understand/ }).check();
  await hold(page, page.getByRole("button", { name: "Hold to delete my account" }));
  await expect(page.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?reauth=1&return_to=%2Fprivacy%23your-account");
  expect(sent).toEqual([{ anonymise_plan_ids: [] }]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeFocused();
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("privacy: the hold is still needed (a click does nothing), and it still deletes", async ({ page }) => {
    await signIn(page);
    const sent = await answer(page, "/api/account/delete", { redirect_to: "/" });
    await page.goto("/privacy");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    const del = page.getByRole("button", { name: "Hold to delete my account" });
    await page.getByRole("checkbox", { name: /^I understand/ }).check();
    await del.click();
    await page.waitForTimeout(300);
    expect(sent).toEqual([]);
    await hold(page, del);
    await expect(page).toHaveURL(`http://localhost:${PORTS.web}/#account-deleted`);
    expect(sent).toEqual([{ anonymise_plan_ids: [] }]);
  });
});
