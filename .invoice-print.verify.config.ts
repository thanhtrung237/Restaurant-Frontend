import config from "./playwright.config"
export default {
  ...config,
  use: { ...config.use, baseURL: "http://127.0.0.1:63896" },
  webServer: {
    ...config.webServer,
    command: "npm run dev -- --host 127.0.0.1 --port 63896 --strictPort",
    url: "http://127.0.0.1:63896",
  },
}
