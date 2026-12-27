import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PLAYWRIGHT_PORT || 4173);

export default defineConfig({
  expect: {
    timeout: 10_000,
  },
  testDir: "./src/tests/playwright",
  retries: 2,
  workers: 1,
  webServer: {
    command: `npm run build && npm run preview${port === 4173 ? "" : ` -- --port ${port}`}`,
    reuseExistingServer: false,
    timeout: 120_000,
    url: `http://127.0.0.1:${port}/ja`,
  },
  use: {
    actionTimeout: 0,
    baseURL: `http://127.0.0.1:${port}`,
    headless: true,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
