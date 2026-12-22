import { defineConfig } from "@playwright/test"
import { existsSync } from "node:fs"
import { loadEnvFile } from "node:process"

if (existsSync(".env.e2e.local")) loadEnvFile(".env.e2e.local")

// The existing QR suite retains its mocked API configuration.
export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  retries: 0,
  timeout: 180_000,
  expect: { timeout: 15_000 },
  outputDir: "test-results-real",
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report-real", open: "never" }],
    ["json", { outputFile: "test-results-real/results.json" }],
  ],
  use: {
    baseURL: process.env.E2E_STAFF_URL || "http://localhost:5173",
    channel: process.env.PW_CHANNEL ?? (process.env.CI ? undefined : "msedge"),
    viewport: { width: 1440, height: 900 },
    headless: true,
  },
})
