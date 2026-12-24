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

test("account: a click doesn't revoke a token; holding does, the row goes and focus lands on the result", async ({ page }) => {
  await signIn(page);
  const sent = await answer(page, "/api/v1/revoke_personal_token", {});
  await page.goto("/account");
  const revoke = page.getByRole("button", { name: "Hold to revoke" });
  await revoke.click();
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await hold(page, revoke);
  await expect(page.getByText("Claude Code on my laptop")).toHaveCount(0);
  const note = page.getByText("Revoked. Agents using it have lost access.");
  await expect(note).toBeVisible();
  await expect(page.locator("#tokens [role=status][tabindex='-1']")).toBeFocused();
  expect(sent).toEqual([{ token_id: "t1" }]);
});

test("account: while a revoke runs, Save and Create a token wait; the revoked token stays gone", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/revoke_personal_token", async (r) => {
    await new Promise((f) => setTimeout(f, 1000));
    await r.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.goto("/account");
  await hold(page, page.getByRole("button", { name: "Hold to revoke" }));
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Create a token" })).toBeDisabled();
  await expect(page.getByText("Revoked. Agents using it have lost access.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Claude Code on my laptop")).toHaveCount(0);
});

test("account: when revoking fails the token comes back", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/v1/revoke_personal_token", { code: "internal" }, 500);
  await page.goto("/account");
  await hold(page, page.getByRole("button", { name: "Hold to revoke" }));
  await expect(page.getByText("That didn't work. Try again.")).toBeVisible();
  await expect(page.getByText("Claude Code on my laptop")).toBeVisible();
});

test("account: the new-token form opens on request and shows the token once", async ({ page }) => {
  await signIn(page);
  await page.goto("/account");
  await expect(page.getByRole("textbox", { name: "Name", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Create a token" }).click();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toBeFocused();
  await name.fill("Codex");
  await page.getByRole("button", { name: "Create token" }).click();
  await expect(page.getByText("dtuca_pat_mock0123456789abcdefghijklmnopqrstuvwxyz")).toBeVisible();
  await expect(page.getByRole("group", { name: /Your new token “Codex”/ })).toBeFocused();
  await expect(page.getByRole("button", { name: "Create a token" })).toBeVisible();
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
  await expect(page).toHaveURL(`http://localhost:${PORTS.web}/`);
  expect(sent).toEqual([{ anonymise_plan_ids: [] }]);
});

test("privacy: signed out, one link signs in and comes back to Your account", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("link", { name: "Download or delete your data" })).toHaveAttribute("href", "/api/auth/login?return_to=%2Fprivacy%23your-account");
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toHaveCount(0);
});

test("privacy: a shared plan can stay online without a name; an old sign-in asks for a new one", async ({ page }) => {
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
  await page.getByRole("checkbox", { name: /^Keep “.+” online without my name$/ }).check();
  await page.getByRole("checkbox", { name: /^I understand/ }).check();
  await hold(page, page.getByRole("button", { name: "Hold to delete my account" }));
  await expect(page.getByRole("link", { name: "Sign in again" })).toHaveAttribute("href", "/api/auth/login?reauth=1&return_to=%2Fprivacy%23your-account");
  expect(sent).toEqual([{ anonymise_plan_ids: [expect.any(String)] }]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeFocused();
});

test("privacy: when the plans can't load, nothing can be deleted", async ({ page }) => {
  await signIn(page);
  await answer(page, "/api/v1/get_me", { code: "internal" }, 500);
  await page.goto("/privacy");
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText(/^Your plans could not load/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Hold to delete my account" })).toHaveCount(0);
});

test("approvals: deleting a plan is approved by holding; Reject stays a click", async ({ page }) => {
  await signIn(page);
  await page.route("**/api/v1/list_approvals", async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    body.approvals = body.approvals.map((a: object) => ({ ...a, action: "delete" }));
    await r.fulfill({ response: res, json: body });
  });
  const sent = await answer(page, "/api/v1/decide_approval", { status: "deleted", approval_id: "00000000-0000-4000-8000-0000000000a1", plan_id: "x", plan_version: 2 });
  await page.goto("/approvals");
  await expect(page.getByRole("heading", { name: "Delete the plan" })).toBeVisible();
  const approve = page.getByRole("button", { name: "Hold to approve" });
  await approve.click();
  await page.waitForTimeout(300);
  expect(sent).toEqual([]);
  await hold(page, approve);
  await expect(page.getByRole("status").filter({ hasText: "Approved: the plan is deleted." })).toBeFocused();
  expect(sent).toEqual([{ approval_id: "00000000-0000-4000-8000-0000000000a1", decision: "approve" }]);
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
    await expect(page).toHaveURL(`http://localhost:${PORTS.web}/`);
    expect(sent).toEqual([{ anonymise_plan_ids: [] }]);
  });
});
