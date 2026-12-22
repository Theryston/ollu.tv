import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

const webOrigin = "http://127.0.0.1:3410";
const apiOrigin = "http://127.0.0.1:3411";
const workspace = resolve(__dirname, "../..");

export default defineConfig({
  testDir: "./test",
  testMatch: "country-room.acceptance.ts",
  use: {
    baseURL: webOrigin,
    browserName: "chromium",
    locale: "en-US",
  },
  webServer: [
    {
      command: "nub run --filter @ollu/api dev",
      cwd: workspace,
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
      command: "nub run --filter @ollu/web dev --port 3410",
      cwd: workspace,
      url: webOrigin,
      env: {
        NEXT_PUBLIC_API_URL: apiOrigin,
        NEXT_PUBLIC_IPINFO_ATTRIBUTION: "true",
      },
    },
  ],
});
