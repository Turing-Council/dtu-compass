import { defineConfig } from "@playwright/test";

// Smoke test of the built app (`pnpm build` first) against e2e/mock-api.ts: no backend needed.
// It runs the standalone server.js that ships in the Docker image six times: against a healthy mock API,
// against one that answers 503 (catalogue loading), against one that answers a routing 404 (wrong API_URL) and
// against one whose published thresholds a test changes (e2e/thresholds.spec.ts) and
// against one that only e2e/report.spec.ts reads the call log of (rule for every spec: never clear the main mock API's call log, parallel tests share it; read it with `?keep` and slice or filter) and
// against one that lists no starter templates (e2e/plan.spec.ts).
export const PORTS = { api: 8100, web: 3200, downApi: 8101, downWeb: 3201, strayApi: 8102, strayWeb: 3202, thresholdsApi: 8103, thresholdsWeb: 3203, reportApi: 8104, reportWeb: 3204, noTemplatesApi: 8105, noTemplatesWeb: 3205 };

export const serverLog = (port: number) => `.next/server-${port}.log`;

const standalone = (port: number, api: number) => ({
  // static/ and public/ are copied in by `just test-web-e2e`. The log is also kept in a file, for specs that check what
  // the server printed (e2e/explore.spec.ts: no "Failed to serialize" from a server action's state).
  command: `node .next/standalone/server.js 2>&1 | tee ${serverLog(port)}`,
  port,
  // The Explore rate limit (lib/rate-limit.ts) is per client and every test is one client: lift it here.
  env: { PORT: String(port), HOSTNAME: "127.0.0.1", API_URL: `http://localhost:${api}`, SITE_URL: `http://localhost:${port}`, TOUR_COURSE: "00105", DISCOVER_RATE_PER_MINUTE: "100000", REPORT_RATE_PER_MINUTE: "100000" },
  reuseExistingServer: !process.env.CI,
});

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORTS.web}`,
    browserName: "chromium",
    // The tour's welcome prompt (I-6) would sit over other specs' pages: every spec starts with it skipped, but e2e/tour.spec.ts.
    storageState: {
      cookies: [],
      origins: Object.entries(PORTS)
        .filter(([k]) => /web$/i.test(k))
        .map(([, p]) => ({ origin: `http://localhost:${p}`, localStorage: [{ name: "tour", value: "skipped" }] })),
    },
  },
  webServer: [
    { command: `node e2e/mock-api.ts ${PORTS.api}`, port: PORTS.api, reuseExistingServer: !process.env.CI },
    { command: `node e2e/mock-api.ts ${PORTS.downApi}`, port: PORTS.downApi, env: { MOCK_UNAVAILABLE: "1" }, reuseExistingServer: !process.env.CI },
    { command: `node e2e/mock-api.ts ${PORTS.strayApi}`, port: PORTS.strayApi, env: { MOCK_GENERIC_404: "1" }, reuseExistingServer: !process.env.CI },
    { command: `node e2e/mock-api.ts ${PORTS.thresholdsApi}`, port: PORTS.thresholdsApi, reuseExistingServer: !process.env.CI },
    { command: `node e2e/mock-api.ts ${PORTS.reportApi}`, port: PORTS.reportApi, reuseExistingServer: !process.env.CI },
    { command: `node e2e/mock-api.ts ${PORTS.noTemplatesApi}`, port: PORTS.noTemplatesApi, env: { MOCK_NO_TEMPLATES: "1" }, reuseExistingServer: !process.env.CI },
    standalone(PORTS.web, PORTS.api),
    standalone(PORTS.downWeb, PORTS.downApi),
    standalone(PORTS.strayWeb, PORTS.strayApi),
    standalone(PORTS.thresholdsWeb, PORTS.thresholdsApi),
    standalone(PORTS.reportWeb, PORTS.reportApi),
    standalone(PORTS.noTemplatesWeb, PORTS.noTemplatesApi),
  ],
});
