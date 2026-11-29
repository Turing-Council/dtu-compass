import { expect, test, type Page } from "@playwright/test";
import { PORTS } from "../playwright.config";

// FDB-01 / FDB-04: "Report a data issue" on the course page. The mock API logs every request body (GET /__calls). This
// spec has its own web and mock API (PORTS.report*). Rule for all specs: never clear a shared mock API's call log; read it
// with `?keep` and slice or filter (here: each test filters on its own note).
const API = `http://localhost:${PORTS.reportApi}`;
test.use({ baseURL: `http://localhost:${PORTS.reportWeb}` });

const reports = async (page: Page, note: string): Promise<string[]> => {
  const calls: string[] = await (await page.request.get(`${API}/__calls?keep`)).json();
  return calls.filter((c) => c.startsWith("/api/v1/report_data_issue") && c.includes(note));
};
// Next's own route announcer is also role=alert: look inside the form.
const alert = (page: Page) => page.locator("form").getByRole("alert");
const body = (call: string) => JSON.parse(call.slice(call.indexOf("{")));
const open = async (page: Page, path = "/course/00105") => {
  await page.goto(path);
  await page.getByRole("button", { name: /Report a data issue|Rapportér en datafejl/ }).click();
};

test("the control is a lazy island: the cached HTML draws no form, only carries its strings", async ({ page, request }) => {
  const html = await (await request.get("/course/00105")).text();
  expect(html).not.toMatch(/<textarea\b/); // the island draws the form in the browser, after the page
  expect(html).not.toMatch(/<button[^>]*>\s*Report a data issue/);
  await page.goto("/course/00105");
  await expect(page.getByRole("button", { name: "Report a data issue" })).toBeVisible();
});

test("report: pick what is wrong, add a note, get thanked, and only the three fields are sent", async ({ page }) => {
  const note = "success-note: the Spring slot is E2A, not E2B";
  await open(page);
  await expect(page.getByRole("button", { name: "Report a data issue" })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("radio", { name: /Schedule/ }).check();
  await page.getByLabel("Details (optional)").fill(note);
  await expect(page.getByText("45 of 4,096 bytes")).toBeVisible();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks — we'll check it.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Report a data issue" })).toBeFocused(); // the form is gone: focus stays put
  await expect(page.getByRole("radio")).toHaveCount(0);
  const sent = await reports(page, "success-note");
  expect(sent).toHaveLength(1);
  expect(body(sent[0])).toEqual({ course_code: "00105", kind: "schedule", note });
});

test("report: nothing from the URL, the plan or localStorage leaves the browser (FDB-04)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("plans", JSON.stringify({ v: 1, active: "p1", plans: [{ id: "p1", title: "my secret plan" }] })));
  await open(page, "/course/00105#v1eJxLTEoFAAHhAKc");
  await page.getByRole("radio", { name: "Prerequisites" }).check();
  await page.getByLabel("Details (optional)").fill("scrub-note");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks — we'll check it.")).toBeVisible();
  const sent = await reports(page, "scrub-note");
  expect(sent).toHaveLength(1);
  expect(Object.keys(body(sent[0])).sort()).toEqual(["course_code", "kind", "note"]);
  expect(sent[0]).not.toMatch(/v1eJx|secret|plans|localhost/);
});

test("report: it works with the keyboard alone and says what it does to a screen reader", async ({ page }) => {
  await page.goto("/course/00105");
  const toggle = page.getByRole("button", { name: "Report a data issue" });
  await toggle.focus();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("group", { name: "What is wrong?" })).toBeVisible();
  await page.keyboard.press("Tab"); // into the radio group
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Grades or evaluations" })).toBeChecked();
  await page.keyboard.press("Tab"); // out of the group, into the note
  await expect(page.getByLabel("Details (optional)")).toBeFocused();
  await page.keyboard.type("keyboard-note");
  await page.keyboard.press("Tab"); // the honeypot is skipped
  await expect(page.getByRole("button", { name: "Send report" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Thanks — we'll check it.")).toBeVisible();
  expect(body((await reports(page, "keyboard-note"))[0]).kind).toBe("grades");
});

test("report: validation, with nothing sent", async ({ page }) => {
  await open(page);
  await page.getByLabel("Details (optional)").fill("validation-note");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(alert(page)).toHaveText("Choose what is wrong.");
  await expect(page.getByRole("group", { name: "What is wrong?" })).toHaveAccessibleDescription("Choose what is wrong.");
  await expect(page.getByRole("radio").first()).toBeFocused();
  await page.getByRole("radio", { name: "Something else" }).check();
  await expect(alert(page)).toHaveCount(0);
  // 4 KB is bytes: 2,049 × "å" is 4,098.
  await page.getByLabel("Details (optional)").fill("å".repeat(2049));
  await expect(page.getByText("4,098 of 4,096 bytes")).toBeVisible();
  await expect(page.getByLabel("Details (optional)")).toHaveAttribute("aria-invalid", "true");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(alert(page)).toHaveText("The note is over the 4 KB limit. Shorten it.");
  await expect(page.getByLabel("Details (optional)")).toBeFocused();
  await expect(page.getByLabel("Details (optional)")).toHaveAccessibleDescription(/over the 4 KB limit/);
  expect(await reports(page, "validation-note")).toHaveLength(0);
  expect(await reports(page, "åå")).toHaveLength(0);
});

test("report: a 429 says when to try again and keeps what was typed", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByLabel("Details (optional)").fill("limit-note [mock:429]");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(alert(page)).toHaveText("Too many reports from this network. Try again in about 4 min.");
  await expect(page.getByLabel("Details (optional)")).toHaveValue("limit-note [mock:429]");
  await expect(page.getByRole("button", { name: "Send report" })).toBeEnabled();
});

test("report: an API that is down is said so, and the text stays", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByLabel("Details (optional)").fill("down-note [mock:503]");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(alert(page)).toContainText("We couldn't send the report.");
  await expect(page.getByLabel("Details (optional)")).toHaveValue("down-note [mock:503]");
});

test("report: a filled honeypot looks like success and sends nothing", async ({ page }) => {
  await open(page);
  await page.getByRole("radio", { name: "Something else" }).check();
  await page.getByLabel("Details (optional)").fill("honeypot-note");
  await page.locator('input[name="hp_field"]').fill("http://spam.example", { force: true });
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Thanks — we'll check it.")).toBeVisible();
  expect(await reports(page, "honeypot-note")).toHaveLength(0);
});

test("report: in Danish", async ({ page }) => {
  await open(page, "/da/course/00105");
  await page.getByRole("radio", { name: "Forudsætninger" }).check();
  await page.getByLabel("Detaljer (valgfrit)").fill("dansk-note");
  await page.getByRole("button", { name: "Send rapport" }).click();
  await expect(page.getByText("Tak — vi kigger på det.")).toBeVisible();
  expect(body((await reports(page, "dansk-note"))[0]).kind).toBe("prereqs");
});
