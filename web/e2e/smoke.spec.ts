import { expect, test } from "@playwright/test";
import { PORTS } from "../playwright.config";

const API = `http://localhost:${PORTS.api}`;
const DOWN = `http://localhost:${PORTS.downWeb}`;
const STRAY = `http://localhost:${PORTS.strayWeb}`;

test("search, then open a course page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Courses from kurser.dtu.dk, updated 20 November 2026.")).toBeVisible(); // footer: one date per source (CAT-12)
  await page.getByRole("combobox", { name: "Search courses" }).fill("algorithms");
  await page.getByRole("button", { name: "Search", exact: true }).click();

  await expect(page).toHaveURL(/\/search\?q=algorithms/);
  await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
  await expect(page.getByText(/^Spring · Mon 13–17.*Thu 8–12/)).toBeVisible(); // decoded slots
  await page.getByRole("link", { name: /Algorithms and Data Structures 1/ }).click();

  await expect(page).toHaveURL(/\/course\/00105$/);
  await expect(page).toHaveTitle("00105 Algorithms and Data Structures 1: grades and evaluations · DTU Compass");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
  await expect(page.getByText("812 answers").first()).toBeVisible();
  await expect(page.getByText(/\bn = [\d,.]+\s*$/)).toHaveCount(0); // every "n = …" names its unit
  await expect(page.getByRole("heading", { name: "Teaching" }).filter({ visible: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where it fits" }).filter({ visible: true })).toBeVisible();
  // Organization (site-wide), Course and BreadcrumbList; no SearchAction.
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.map((j) => JSON.parse(j)["@type"])).toEqual(["Organization", "Course", "BreadcrumbList"]);
  expect(ld.join()).not.toContain("SearchAction");
  // Scraped HTML is sanitised on render (SEC-01): the fixture's <script> never reaches the page.
  expect(await page.content()).not.toContain("alert(1)");
});

test("a course view makes one full get_courses call for the course", async ({ page, request }) => {
  await page.goto("/course/00456"); // a course no other test opens, as the log is shared by parallel tests (read with ?keep: never clear it under them)
  const calls: string[] = await (await request.get(`${API}/__calls?keep`)).json();
  // The page, its metadata and its not-found state share one lookup; proxy.ts adds one cheap summary call to tell 404 from 200.
  expect(calls.filter((c) => c.startsWith("/api/v1/get_courses?codes=00456&detail=full"))).toHaveLength(1);
  expect(calls.filter((c) => c.startsWith("/api/v1/get_courses?codes=00456&detail=summary"))).toHaveLength(1);
});

test("the similar courses end with a link to more of them (CRS-09)", async ({ page }) => {
  await page.goto("/course/00105");
  await expect(page.locator("#similar").getByRole("link", { name: "More like this" })).toHaveAttribute("href", "/search?like=00105");
});

test("grade distributions switch by term, with an address for each", async ({ page }) => {
  await page.goto("/course/00105", { waitUntil: "networkidle" });
  const card = page.locator("#grades");
  await expect(card.getByText(/^Bars: 1,712 grades/)).toBeVisible();
  const choose = async (term: string) => {
    await card.getByRole("button", { name: /Choose a term$/ }).click();
    await page.getByRole("menuitemradio", { name: term }).or(page.getByRole("menuitem", { name: term })).click();
  };
  await choose("August 2023");
  await expect(page).toHaveURL(/term=2023-aug/);
  await expect(card.getByText(/Bars: 41 grades .* in August 2023/i)).toBeVisible();
  await choose("August 2024");
  await expect(page).toHaveURL(/term=2024-aug/);
  await expect(card.getByText("DTU hides these grades")).toBeVisible();
  await page.goBack();
  await expect(card.getByText(/Bars: 41 grades .* in August 2023/i)).toBeVisible();
  await choose("All terms");
  await expect(page).toHaveURL(/\/course\/00105$/);
});

test("bug18: failed bars are hollow, passed bars solid, and every bar has a visible label", async ({ page }) => {
  await page.goto("/course/00105");
  const chart = page.getByRole("img", { name: /^Grades: −3 / }).first();
  await expect(chart).toHaveAccessibleName(/12 \d+% \(\d+\)\. Based on [\d,]+ grades\.$/); // one sentence with the numbers (CRS-04)
  const look = (cls: string) => chart.locator(cls).first().evaluate((e) => ({ fill: getComputedStyle(e).backgroundColor, line: getComputedStyle(e).borderTopWidth }));
  const failed = await look("[class*='border-chart-fail'][style]");
  const passed = await look("[class*='bg-chart-pass'][style]");
  expect(parseFloat(failed.line)).toBeGreaterThan(0); // colour is not the only signal
  expect(parseFloat(passed.line)).toBe(0);
  expect(failed.fill).not.toBe(passed.fill);
  await expect(chart.getByText("Failed", { exact: true })).toBeVisible();
  await expect(chart.getByText("Passed", { exact: true })).toBeVisible();
  const label = chart.getByText(/^\d+%$/).first();
  await expect(label).toBeVisible();
  expect(await label.evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  expect(await label.evaluate((e) => getComputedStyle(e).color)).not.toMatch(/, 0\)$|transparent/);
});

test("bug18: a pass or fail course has no bars that look like grades: it says so in words", async ({ page }) => {
  await page.goto("/course/00700"); // pass/fail only
  await expect(page.getByText("This course is pass or fail", { exact: true })).toBeVisible();
  await expect(page.getByText(/^\d+% of [\d,]+ students passed\. There is no average\.$/)).toBeVisible();
  await expect(page.getByRole("img", { name: /^Grades: / })).toHaveCount(0);
});

test("bug07: a missing 'Learning objectives' section is left out, never printed as None", async ({ page }) => {
  await page.goto("/course/00701/official"); // every text field is null
  await expect(page.getByRole("heading", { name: "Learning objectives" })).toHaveCount(0);
  await expect(page.getByText("None", { exact: true })).toHaveCount(0);
  await page.goto("/course/00105/official");
  await expect(page.getByRole("heading", { name: "Learning objectives" })).toHaveCount(1);
});

test("pass/fail courses say so instead of 'No data'", async ({ page }) => {
  await page.goto("/course/00700");
  await expect(page.getByText("This course is pass or fail.", { exact: true }).first()).toBeVisible();
});

test("the week names the period of each set of days", async ({ page }) => {
  await page.goto("/course/00700");
  await expect(page.getByRole("complementary", { name: "Course facts" }).getByText(/Monday 8–12 and Thursday 13–17, slots E1A and E1B/)).toBeVisible();
});

test("alternative schedules are drawn as one grid each (#96)", async ({ page }) => {
  await page.goto("/course/00115");
  const side = page.getByRole("complementary", { name: "Course facts" });
  await expect(side.getByText("Autumn, option 1 of 2")).toBeVisible();
  await expect(side.getByText("Autumn, option 2 of 2")).toBeVisible();
});

test("a new course says once that its numbers come later", async ({ page }) => {
  await page.goto("/course/00701");
  await expect(page.getByText("New course. Grades and answers come after the first exam.")).toHaveCount(1);
  await expect(page.getByText("No grades yet")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "What students say" })).toHaveCount(0);
});

test("small samples: no average grade below 5 students; what DTU recommends you know is a list", async ({ page }) => {
  await page.goto("/course/00999");
  await expect(page.getByText("10.4")).toHaveCount(0);
  await page.goto("/course/00999/prerequisites");
  for (const words of ["Python programming", "linear algebra", "basic statistics"]) await expect(page.getByRole("main").getByText(words).first()).toBeVisible();
});

test("filter changes apply right away and keep defaults out of the URL", async ({ page }) => {
  await page.goto("/search?q=algorithms", { waitUntil: "networkidle" }); // hydrated
  await page.getByRole("group", { name: "Level" }).getByRole("checkbox", { name: /Bachelor/ }).check();
  await expect(page).toHaveURL(/level=BSc/);
  await page.waitForLoadState("networkidle"); // the new page is hydrated before the next change (else it can race)
  expect(page.url()).not.toMatch(/sort=|order=/);
  await page.getByRole("button", { name: /^Sort by/ }).filter({ visible: true }).click();
  await page.getByRole("menuitemradio", { name: "Title, A to Z" }).click();
  await expect(page).toHaveURL(/sort=title/);
});

test("metric explanations open as popovers", async ({ page }) => {
  await page.goto("/course/00105");
  await page.getByRole("button", { name: "What “Student rating” means" }).click();
  await expect(page.getByRole("note", { name: "Student rating" })).toBeVisible();
});

test("unknown course is a real 404 with suggestions", async ({ page }) => {
  const res = await page.goto("/course/00199");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "No course 00199" })).toBeVisible();
  await expect(page.getByRole("link", { name: /00105/ })).toBeVisible();

  const year = await page.goto("/course/00105/2019-2020");
  expect(year?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "00105 wasn’t offered in 2019–2020" })).toBeVisible();
  await expect(page.getByRole("link", { name: /2025–2026/ })).toBeVisible();
});

test("a page that is not found says so in the title of the tab, once (UX-03)", async ({ page, request }) => {
  for (const [path, title] of [
    ["/nope", "This page doesn’t exist"],
    ["/da/nope", "Denne side findes ikke"],
    ["/course/00199", "Course not found"],
    ["/da/course/00199", "Kurset findes ikke"],
    ["/course/00105/2019-2020", "Course not found"],
  ] as const) {
    await page.goto(path);
    await expect(page, path).toHaveTitle(`${title} · DTU Compass`);
    expect((await (await request.get(path)).text()).match(/<title>/g), path).toHaveLength(1);
  }
});

// #56: the 404 is server-rendered inside the root layout (not Next's empty client-side error shell).
test("course 404s are server-rendered with the theme script, the shell and noindex", async ({ request }) => {
  for (const [path, heading] of [
    ["/course/00199", "No course 00199"],
    ["/course/00105/2019-2020", "00105 wasn’t offered in 2019–2020"],
    ["/course/00105/not-a-year", "No course 00105"],
    ["/da/course/00199", "Intet kursus 00199"],
  ] as const) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(404);
    const html = await res.text();
    expect(html, path).not.toContain("__next_error__");
    expect(html, path).toContain(heading);
    expect(html, path).toContain('localStorage.getItem("theme")'); // the head script, so a saved dark theme applies
    expect(html, path).toContain('name="robots" content="noindex'); // not indexed
    expect(html, path).toContain(path.startsWith("/da") ? "Gå til indhold" : "Skip to content"); // the root layout's skip link
    // Cached under the same CSP as any /course page: inline scripts allowed, no nonce.
    expect(res.headers()["content-security-policy"], path).toContain("script-src 'self' 'unsafe-inline'");
  }
});

// Light is the default whatever the device is set to, and the browser's own bar follows the theme (UX-03).
test("theme: light until somebody chooses another one, Same as device follows it, and the browser's bar has the same colour", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/about");
  const [LIGHT, DARK] = ["rgb(255, 255, 255)", "rgb(30, 26, 27)"];
  const look = () => page.getByRole("banner").evaluate((el) => getComputedStyle(el).backgroundColor);
  const colours = () => page.locator('meta[name="theme-color"]').evaluateAll((ms) => ms.map((m) => `${/dark/.test((m as HTMLMetaElement).media) ? "dark" : "light"} ${(m as HTMLMetaElement).content}`).sort());
  expect(await look()).toBe(LIGHT);
  expect([...new Set(await colours())]).toEqual(["dark #FFFFFF", "light #FFFFFF"]);
  const choose = async (theme: string) => {
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: /^Theme/ }).click();
    await page.getByRole("menuitemradio", { name: theme }).click();
  };
  // Each choice holds at once and after a reload.
  const holds = async (theme: string, tags: string[]) => {
    await expect.poll(look).toBe(theme);
    await expect.poll(async () => [...new Set(await colours())]).toEqual(tags);
    await page.reload();
    expect(await look()).toBe(theme);
    await expect.poll(async () => [...new Set(await colours())]).toEqual(tags);
  };
  await choose("Same as device");
  await holds(DARK, ["dark #1E1A1B", "light #FFFFFF"]);
  await page.emulateMedia({ colorScheme: "light" });
  await holds(LIGHT, ["dark #1E1A1B", "light #FFFFFF"]);
  await choose("Dark");
  await holds(DARK, ["dark #1E1A1B", "light #1E1A1B"]);
  await page.emulateMedia({ colorScheme: "dark" });
  await choose("Light");
  await holds(LIGHT, ["dark #FFFFFF", "light #FFFFFF"]);
});

test("a saved dark theme applies to a course 404", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("theme", "dark"));
  const res = await page.goto("/course/00199");
  expect(res?.status()).toBe(404);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("the internal not-found page can't be reached or forged directly", async ({ request }) => {
  const forged: Record<string, string>[] = [{}, { "x-proxy-pass": "guess", "x-course-miss": encodeURIComponent('{"code":"EVIL1"}') }];
  for (const headers of forged) {
    const res = await request.get("/course-not-found", { headers });
    expect(res.status()).toBe(404);
    expect(await res.text()).not.toContain("EVIL1");
  }
});

test("lower-case codes redirect to the canonical URL", async ({ request }) => {
  const res = await request.get("/course/ab123", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toMatch(/\/course\/AB123$/);
});

test("v1 redirects: /course/xxxxx and /random go to a random course, /browse maps its filters, /faq works", async ({ request }) => {
  for (const path of ["/course/xxxxx", "/course/XXXXX", "/random"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBeGreaterThanOrEqual(300);
    expect(res.status(), path).toBeLessThan(400);
    expect(res.headers().location, path).toMatch(/\/random$|\/course\/[A-Z0-9]{5}$/);
  }
  const slash = await request.get("/random/", { maxRedirects: 0 });
  expect(slash.headers().location).toMatch(/\/random$/);
  const browse = await request.get("/browse?dk=language&eng=language&bsc=course_type&Mon%208-12=timetable&sort_by=rating", { maxRedirects: 0 });
  expect(browse.status()).toBe(301);
  expect(browse.headers().location).toMatch(/\/search\?lang=Danish&lang=English&level=BSc&slot=E1A&slot=F1A&sort=rating&order=desc$/);
  expect((await request.get("/browse", { maxRedirects: 0 })).headers().location).toMatch(/\/search$/);
  const recommender = await request.get("/recommender", { maxRedirects: 0 });
  expect(recommender.status()).toBe(301);
  expect(recommender.headers().location).toMatch(/\/search$/);
  expect((await request.get("/da/recommender", { maxRedirects: 0 })).headers().location).toMatch(/\/da\/search$/);
  expect((await request.get("/faq")).status()).toBe(200);
  // The Danish prefix survives every redirect.
  expect((await request.get("/da/browse?eng=language", { maxRedirects: 0 })).headers().location).toMatch(/\/da\/search\?lang=English$/);
  expect((await request.get("/da/course/ab123", { maxRedirects: 0 })).headers().location).toMatch(/\/da\/course\/AB123$/);
});

test("a v1 browse link lands on a working search", async ({ page }) => {
  await page.goto("/browse?eng=language&bsc=course_type");
  await expect(page).toHaveURL(/\/search\?lang=English&level=BSc$/);
  await expect(page.getByRole("heading", { level: 1, name: /courses?$/ })).toBeVisible();
});

test("security headers are set", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["x-powered-by"]).toBeUndefined();
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

// SEC-01 / ADR-002: a nonce on uncached pages, inline scripts allowed only on CDN-cached ones.
const CSP_ROUTES = [
  "/",
  "/search?q=algorithms",
  "/search?q=nothing-matches",
  "/connect",
  "/search",
  "/da/search",
  "/plan",
  "/da/plan",
  "/plan/import",
  "/course/00105",
  "/course/00700/2025-2026",
  "/course/00105/evaluations",
  "/course/00105/prerequisites",
  "/course/00105/official",
  "/course/00199",
  "/course/00105/2019-2020",
  "/da",
  "/da/course/00105",
  "/da/course/00199",
  "/methodology",
  "/da/methodology",
  "/no-such-page",
  // Dotted paths that aren't assets still get the full policy.
  "/foo.bar",
  "/search.php?q=x",
  "/course/00105.x",
  "/p/abc.html",
];
const CDN_CACHED = /^\/(da\/)?(course|templates|p)\//;

test("a client-sent x-nonce never reaches the page", async ({ request }) => {
  for (const path of ["/search", "/course/00105"]) {
    const res = await request.get(path, { headers: { "x-nonce": "attacker" } });
    expect(await res.text(), path).not.toContain("attacker");
  }
});

test("every page sends a Content-Security-Policy", async ({ request }) => {
  for (const path of CSP_ROUTES) {
    const csp = (await request.get(path)).headers()["content-security-policy"] ?? "";
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "form-action 'self'"]) {
      expect(csp, path).toContain(d);
    }
    expect(csp, path).not.toContain("unsafe-eval");
    if (CDN_CACHED.test(path)) expect(csp, path).toContain("script-src 'self' 'unsafe-inline'");
    else expect(csp, path).toMatch(/script-src 'self' 'nonce-[\w+/=]+' 'strict-dynamic'/);
  }
  const nonce = async () => /'nonce-([^']+)'/.exec((await request.get("/search")).headers()["content-security-policy"])?.[1];
  expect(await nonce()).not.toBe(await nonce()); // fresh per request
});

test("pages hydrate and run with zero CSP violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Minified React error|hydrat/i.test(m.text())) violations.push(`${page.url()}: ${m.text()}`);
  });
  // React reports a failed hydration (#418, then the whole page re-renders on the client) through window.reportError: a page error.
  page.on("pageerror", (e) => violations.push(`${page.url()}: ${e.message}`));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => console.error(`Content Security Policy: ${e.violatedDirective} ${e.blockedURI}`));
    localStorage.setItem("theme", "dark");
  });
  for (const path of CSP_ROUTES) {
    await page.goto(path);
    // The inline theme script ran, on 404s too.
    await expect(page.locator("html"), path).toHaveAttribute("data-theme", "dark");
    // Hydrated: the menu's code loads under the policy and the theme changes.
    await page.getByRole("button", { name: "Menu", exact: true }).click();
    await page.getByRole("menuitem", { name: /^(Theme|Tema)/ }).click();
    await page.getByRole("menuitemradio", { name: /^(Same as device|Som enheden)$/ }).click();
    await expect(page.locator("html"), path).toHaveAttribute("data-theme", "system");
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
  }
  // Client-side navigation from a nonce page into a course page loads its chunks under the policy.
  await page.goto("/search?q=algorithms");
  await page.getByRole("link", { name: /Algorithms and Data Structures 1/ }).click();
  await expect(page).toHaveURL(/\/course\/00105$/);
  await page.getByRole("button", { name: "What “Student rating” means" }).click();
  await expect(page.getByRole("note", { name: "Student rating" })).toBeVisible();
  expect(violations).toEqual([]);
});

test("API unavailable: a 5xx the CDN won't cache, never 200 or 404", async ({ request, page }) => {
  for (const path of ["/course/00105", "/course/99999", "/search?q=algorithms"]) {
    const res = await request.get(`${DOWN}${path}`);
    expect(res.status(), path).toBeGreaterThanOrEqual(500);
    expect(res.headers()["cache-control"], path).toContain("no-store");
  }
  await page.goto(`${DOWN}/course/00105`);
  await expect(page.getByRole("heading", { name: "DTU Compass is not available right now" })).toBeVisible();
});

// A routing 404 (wrong API_URL, API version mismatch) is a fault, not a missing course: never a 404 a CDN would cache.
test("an API that answers a generic 404 gives a 5xx, never a course 404", async ({ request }) => {
  for (const path of ["/course/00105", "/course/00199", "/course/00105/2024-2025", "/course/TEXT1", "/da/course/00105"]) {
    const res = await request.get(`${STRAY}${path}`);
    expect(res.status(), path).toBeGreaterThanOrEqual(500);
    expect(res.headers()["cache-control"], path).toContain("no-store");
    expect(await res.text(), path).not.toMatch(/No course \w*\d|Intet kursus \w*\d/); // the heading of a course 404 ("No course matches" is a text of the search window)
  }
  // Malformed codes and years don't need the API to be a 404.
  expect((await request.get(`${STRAY}/course/00105/not-a-year`)).status()).toBe(404);
});

for (const width of [320, 375]) {
  test(`no horizontal scroll at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/search?q=algorithms", "/search", "/da/search", "/search?like=00105", "/plan", "/da/plan", "/course/00105", "/course/00701", "/course/00999", "/course/00105/evaluations", "/course/00701/prerequisites", "/course/00999/official", "/da/course/00105/evaluations", "/connect", "/da/course/00105", "/da/search?q=algorithms", "/about", "/faq", "/methodology", "/da/methodology", "/data", "/privacy", "/course/00199"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
}

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the search form filters through the URL", async ({ page }) => {
    await page.goto("/search");
    await page.getByRole("searchbox", { name: "Search courses" }).fill("algorithms");
    await page.getByRole("group", { name: "Level" }).getByRole("checkbox", { name: /Bachelor/ }).check();
    await page.getByRole("button", { name: "Search", exact: true }).click();

    await expect(page).toHaveURL(/q=algorithms/);
    await expect(page).toHaveURL(/level=BSc/);
    await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();

    await page.getByRole("link", { name: "Remove Bachelor (BSc)" }).click();
    await expect(page).not.toHaveURL(/level=BSc/);
    await expect(page).toHaveURL(/q=algorithms/);
  });

  test("zero results offer a way out", async ({ page }) => {
    await page.goto("/search?q=algorithms&level=MSc");
    await expect(page.getByText("No course matches all of this")).toBeVisible();
    await page.getByRole("link", { name: "Without Master (MSc): 2 courses" }).click();
    await expect(page.getByRole("heading", { name: "2 courses" })).toBeVisible();
  });
});

test.describe("language", () => {
  test("Danish is a /da URL with lang, Danish UI strings and the Danish title first", async ({ page }) => {
    await page.goto("/da/course/00105");
    await expect(page.locator("html")).toHaveAttribute("lang", "da");
    await expect(page).toHaveTitle("00105 Algoritmer og datastrukturer 1: karakterer og evalueringer · DTU Compass");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algoritmer og datastrukturer 1");
    await expect(page.getByRole("heading", { name: "Undervisning" }).filter({ visible: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Hvor det passer ind" }).filter({ visible: true })).toBeVisible();
    await expect(page.getByText("812 svar").first()).toBeVisible();
    // Danish number format and periods.
    await expect(page.getByText("7,5 ECTS", { exact: true })).toBeVisible();
    for (const tag of ["Dansk", "Engelsk", "Bachelor"]) await expect(page.getByText(tag, { exact: true }).filter({ visible: true }).first()).toBeVisible(); // language and level labels are translated
    await expect(page.locator("#grades").getByRole("button")).toHaveText("Alle terminer"); // the term picker
    // Links stay in Danish.
    await expect(page.getByRole("link", { name: "Om", exact: true })).toHaveAttribute("href", "/da/about");
    await page.getByRole("link", { name: /^00110/ }).first().click();
    await expect(page).toHaveURL(/\/da\/course\/00110$/);
  });

  test("English course pages keep the English title and lang", async ({ page }) => {
    await page.goto("/course/00105");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Algorithms and Data Structures 1");
  });

  test("canonical, hreflang and Open Graph are per language", async ({ request }) => {
    for (const [path, self] of [["/course/00105", "/course/00105"], ["/da/course/00105", "/da/course/00105"]]) {
      const html = await (await request.get(path)).text();
      expect(html, path).toContain(`rel="canonical" href="http://localhost:3200${self}"`);
      expect(html, path).toMatch(/hrefLang="en" href="[^"]*\/course\/00105"/);
      expect(html, path).toMatch(/hrefLang="da" href="[^"]*\/da\/course\/00105"/);
      expect(html, path).toMatch(/hrefLang="x-default" href="[^"]*\/course\/00105"/);
      expect(html, path).toMatch(/property="og:image" content="[^"]*\/course\/00105\/opengraph-image/); // per-course share image (CRS-12)
      expect(html, path).toContain(`property="og:url" content="http://localhost:3200${self}"`);
    }
  });

  test("the cached course HTML does not vary with cookies, Accept-Language or a client-sent locale", async ({ request }) => {
    const dressed = await (
      await request.get("/course/00105", { headers: { cookie: "locale=da; NEXT_LOCALE=da", "accept-language": "da-DK,da;q=0.9", "x-locale": "da" } })
    ).text();
    expect(dressed).toContain('<html lang="en"');
    expect(dressed).toContain("Where it fits");
    expect(dressed).not.toContain("Hvor det passer ind");
    expect(dressed).toContain('rel="canonical" href="http://localhost:3200/course/00105"');
    // The same URL is also the same without them: every Danish page has its own /da URL instead.
    const plain = await (await request.get("/course/00105")).text();
    expect(plain).toContain("Where it fits");
  });

  test("the switch is a plain link to the same page in the other language, without JavaScript", async ({ browser }) => {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto("/search?q=algorithms&level=BSc");
    const sw = page.getByRole("link", { name: "Dansk: dette site på dansk" });
    await expect(sw).toHaveAttribute("href", "/da/search?q=algorithms&level=BSc");
    await sw.click();
    await expect(page).toHaveURL(/\/da\/search\?q=algorithms&level=BSc$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "da");
    await expect(page.getByRole("link", { name: "English: this site in English" })).toHaveAttribute("href", "/search?q=algorithms&level=BSc");
    await ctx.close();
  });

  test("switching language follows soft navigation, and a Danish choice is remembered", async ({ page }) => {
    await page.goto("/search?q=algorithms");
    await page.getByRole("link", { name: /Algorithms and Data Structures 1/ }).click(); // client-side navigation
    await expect(page).toHaveURL(/\/course\/00105$/);
    await page.getByRole("link", { name: "Dansk: dette site på dansk" }).click();
    await expect(page).toHaveURL(/\/da\/course\/00105$/);
    expect(await page.evaluate(() => localStorage.getItem("locale"))).toBe("da");
    // A later visit to an English URL goes to its Danish twin before first paint...
    await page.goto("/about");
    await expect(page).toHaveURL(/\/da\/about$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "da");
    // ...until English is chosen again.
    await page.getByRole("link", { name: "English: this site in English" }).click();
    await expect(page).toHaveURL(/\/about$/);
    await page.goto("/faq");
    await expect(page).toHaveURL(/\/faq$/);
  });

  test("the search form and links stay in the language", async ({ page }) => {
    await page.goto("/da");
    await page.getByRole("combobox", { name: "Søg i kurser" }).fill("algorithms");
    await page.getByRole("button", { name: "Søg", exact: true }).click();
    await expect(page).toHaveURL(/\/da\/search\?q=algorithms/);
    await expect(page.getByRole("heading", { name: "2 kurser" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Algoritmer og datastrukturer 1/ })).toHaveAttribute("href", "/da/course/00105");
  });
});

test.describe("info pages and SEO files", () => {
  test("About, FAQ, How it's calculated, Data and Privacy render in both languages", async ({ page }) => {
    for (const [path, h1] of [
      ["/about", "About DTU Compass"],
      ["/faq", "Questions and answers"],
      ["/methodology", "How it’s calculated"],
      ["/data", "Data status"],
      ["/privacy", "Privacy"],
      ["/da/about", "Om DTU Compass"],
      ["/da/faq", "Spørgsmål og svar"],
      ["/da/methodology", "Sådan regner vi"],
      ["/da/data", "Datastatus"],
      ["/da/privacy", "Privatliv"],
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(h1);
    }
  });

  test("About credits DTU Course Analyzer and Jonatan Rasmussen", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByText("Jonatan Rasmussen")).toBeVisible();
    await expect(page.getByRole("link", { name: "DTU Course Analyzer on GitHub" })).toHaveAttribute("href", /JonatanRasmussen/);
  });

  test("Methodology states each metric's formula", async ({ page }) => {
    await page.goto("/methodology");
    for (const id of ["grades", "levels", "hidden", "evaluations", "workload", "students", "best-value", "limits"]) await expect(page.locator(`#${id}`)).toBeVisible();
    await expect(page.getByText(/Σ\(grade × students\)/)).toBeVisible();
    await expect(page.getByText(/3 students or fewer/)).toBeVisible();
    await expect(page.getByText("distance of the rating − distance of the workload")).toBeVisible();
    await page.goto("/da/methodology"); // the same formulas from the API, in Danish
    await expect(page.getByText(/Σ\(karakter × studerende\)/)).toBeVisible();
  });

  test("Data shows freshness from get_dataset_info, the licence and DTU as source", async ({ page }) => {
    await page.goto("/data");
    const main = page.getByRole("main"); // the footer has the dates too
    await expect(main.getByText("20 November 2026")).toBeVisible();
    await expect(main.getByText("1 September 2026")).toBeVisible();
    await expect(page.getByRole("link", { name: /CC BY 4\.0/ })).toBeVisible();
    await expect(page.getByText(/Technical University of Denmark/)).toBeVisible();
  });

  test("How it's calculated: the limits and the example numbers come from the API", async ({ page }) => {
    await page.goto("/methodology");
    const row = (name: string) => page.getByRole("row", { name });
    await expect(row("Average grade")).toContainText("Up to 6.9");
    await expect(row("Workload, 1 to 5")).toContainText("Heavy, from 3.7");
    await expect(page.getByText(/^02451: .* sign-ups passed, which is/)).toBeVisible();
    await page.goto("/da/methodology");
    await expect(row("Beståelsesprocent")).toContainText("Fra 98\u00a0%");
    await expect(page.getByText(/^02451: .* tilmeldte bestod, og det er/)).toBeVisible();
  });

  test("How it's calculated and Data status without the API: a message in place of the numbers, the rest stays", async ({ page }) => {
    expect((await page.goto(`${DOWN}/methodology`))?.status()).toBe(200);
    await expect(page.getByRole("alert").filter({ hasText: "The formulas could not load" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/methodology");
    await expect(page.locator("#grades")).toHaveCount(0);
    expect((await page.goto(`${DOWN}/data`))?.status()).toBe(200);
    await expect(page.getByRole("alert").filter({ hasText: "We can’t show the dates right now" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What is in it" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /karakterer\.dtu\.dk/ })).toBeVisible();
  });

  test("Privacy says no cookies, and none are set", async ({ page, context }) => {
    await page.goto("/privacy");
    await expect(page.getByText("You can use DTU Compass without signing in, and then we set no cookies.")).toBeVisible();
    await page.goto("/course/00105");
    expect(await context.cookies()).toEqual([]);
  });

  test("the footer links to every info page", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("navigation", { name: "Footer" });
    for (const [name, href] of [["About", "/about"], ["Questions and answers", "/faq"], ["How it’s calculated", "/methodology"], ["Data status", "/data"], ["Privacy", "/privacy"]]) {
      await expect(footer.getByRole("link", { name, exact: true })).toHaveAttribute("href", href);
    }
  });

  test("robots.txt and sitemap.xml", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    expect(robots).toContain("Sitemap: http://localhost:3200/sitemap.xml");
    expect(robots).toMatch(/Disallow: \/search/);
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("<loc>http://localhost:3200/course/00105</loc>");
    expect(xml).toContain("<loc>http://localhost:3200/da/course/00105</loc>");
    expect(xml).toContain('hreflang="da" href="http://localhost:3200/da/course/00105"');
    expect(xml).toContain("<loc>http://localhost:3200/methodology</loc>");
    expect(xml).toContain("<loc>http://localhost:3200/plan</loc>");
    expect(xml).not.toContain("/course/00100"); // discontinued courses are left out
  });

  test("a course's share image is served: proxy.ts doesn't read opengraph-image as a year (CRS-12)", async ({ page, request }) => {
    await page.goto("/course/00105");
    const url = await page.locator('meta[property="og:image"]').getAttribute("content");
    expect(url).toMatch(/\/course\/00105\/opengraph-image/);
    const res = await request.get(new URL(url!).pathname); // the absolute URL points at SITE_URL; the path is what the server serves
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toBe("image/png");
    expect(res.headers()["cache-control"]).toBe("public, max-age=3600"); // not ImageResponse's one-year default: the stats change per release
    expect((await res.body()).subarray(1, 4).toString()).toBe("PNG");
    expect((await request.get("/course/00199/opengraph-image")).status()).toBe(404); // an unknown course is still a 404
  });

  test("the sitemap's course list is cached in the process, so a crawler hit doesn't fan out to the API", async ({ request }) => {
    await request.get("/sitemap.xml"); // builds (or reuses) the list
    const seen = ((await (await request.get(`${API}/__calls?keep`)).json()) as string[]).length; // ?keep: other tests count calls in this log
    expect((await request.get("/sitemap.xml")).status()).toBe(200);
    const calls: string[] = ((await (await request.get(`${API}/__calls?keep`)).json()) as string[]).slice(seen);
    expect(calls.filter((c) => c.startsWith("/api/v1/search_courses?") && c.includes("sort=code"))).toHaveLength(0);
  });
});
