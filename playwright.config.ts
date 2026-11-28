import { defineConfig } from "@playwright/test"
export default defineConfig({
  testDir: "./tests/qr",
  fullyParallel: true,
  use: {
    baseURL: "http://127.0.0.1:5179",
    browserName: "chromium",
    channel: process.env.PW_CHANNEL ?? (process.env.CI ? undefined : "msedge"),
    headless: true,
  },
  reporter: [["list"], ["html", { open: "never" }]],
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 5179 --strictPort",
    env: {
      VITE_PLATFORM_HOSTNAME: "platform.pos.test",
      VITE_CUSTOMER_BASE_URL: "https://order.pos.test/",
    },
    url: "http://127.0.0.1:5179",
    reuseExistingServer: false,
  },
})
