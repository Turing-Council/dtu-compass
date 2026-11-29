import { defineConfig } from "@playwright/test";

// Smoke test of the built app (`pnpm build` first) against e2e/mock-api.ts: no backend needed.
const API = 8100;
const WEB = 3200;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: `http://localhost:${WEB}`, browserName: "chromium" },
  webServer: [
    { command: `node e2e/mock-api.ts ${API}`, port: API, reuseExistingServer: !process.env.CI },
    {
      command: `pnpm exec next start -p ${WEB}`,
      port: WEB,
      env: { API_URL: `http://localhost:${API}`, SITE_URL: `http://localhost:${WEB}` },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
