import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";

const externalWeb = process.env.PLAYWRIGHT_BASE_URL;
const webOrigin = "http://127.0.0.1:3410";
const apiOrigin = "http://127.0.0.1:3411";
const dependencies = externalWeb ? [] : ["presence"];

export default defineConfig({
  // Run independent cases alongside one recorded call at a time.
  workers: externalWeb ? undefined : 3,
  testDir: "./test",
  testMatch: externalWeb ? "**/*.spec.ts" : ["**/*.spec.ts", "**/*.acceptance.ts"],
  use: {
    baseURL: externalWeb ?? webOrigin,
    browserName: "chromium",
    locale: "en-US",
  },
  projects: [
    // Exact-count scenarios run before other tests put Guests in the 30-second grace period.
    ...(externalWeb ? [] : [{ name: "presence", testMatch: "**/*.presence.ts", workers: 1 }]),
    { name: "desktop", dependencies, use: { viewport: { width: 1440, height: 900 } } },
    // Avoid overlapping the same two-way queue on different viewports.
    { name: "mobile", dependencies: externalWeb ? [] : ["desktop"], use: { viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true } },
  ],
  webServer: externalWeb ? undefined : [
    {
      command: "nub test/acceptance-api.ts",
      cwd: "../api",
      url: `${apiOrigin}/country-room/suggestion`,
      env: {
        API_HOST: "127.0.0.1",
        NODE_ENV: "test",
        LOCAL_TEST_ORIGINS: "true",
        API_PORT: "3411",
        WEB_ORIGIN: webOrigin,
        DATABASE_URL: process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu",
        REDIS_URL: process.env.PLAYWRIGHT_REDIS_URL ?? "redis://127.0.0.1:63799",
        GUEST_LIMIT: "10000", SEARCH_LIMIT: "10000",
        SIGN_IN_LIMIT: "6", SIGN_IN_WINDOW_SECONDS: "6",
        PRESENCE_NAMESPACE: randomUUID(),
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
