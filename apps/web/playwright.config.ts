import { defineConfig } from "@playwright/test";

const externalWeb = process.env.PLAYWRIGHT_BASE_URL;
const webOrigin = "http://127.0.0.1:3410";
const apiOrigin = "http://127.0.0.1:3411";

export default defineConfig({
  testDir: "./test",
  testMatch: externalWeb ? "**/*.spec.ts" : ["**/*.spec.ts", "**/*.acceptance.ts"],
  use: {
    baseURL: externalWeb ?? webOrigin,
    browserName: "chromium",
    locale: "en-US",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "mobile", use: { viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true } },
  ],
  webServer: externalWeb ? undefined : [
    {
      command: "nub src/main.ts",
      cwd: "../api",
      url: `${apiOrigin}/country-room/suggestion`,
      env: {
        API_HOST: "127.0.0.1",
        API_PORT: "3411",
        WEB_ORIGIN: webOrigin,
        DATABASE_URL: "postgresql://ollu:ollu@127.0.0.1:54329/ollu",
        TRUSTED_PROXIES: "",
        CLOUDFLARE_TRUSTED_PROXIES: "127.0.0.1",
        IPINFO_TOKEN: "",
      },
    },
    {
      command: "nub run dev --port 3410",
      url: webOrigin,
      env: { NEXT_PUBLIC_API_URL: apiOrigin },
      timeout: 120_000,
    },
  ],
});
