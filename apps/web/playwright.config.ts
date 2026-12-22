import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test",
  use: {
    baseURL: "http://127.0.0.1:3000",
    browserName: "chromium",
    locale: "en-US",
  },
});
