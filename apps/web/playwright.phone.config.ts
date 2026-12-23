import { defineConfig } from "@playwright/test";
import defaults from "./playwright.config";

const { OLLU_PHONE_HOME: home, OLLU_PHONE_WEB: web, OLLU_PHONE_API: api, OLLU_PHONE_LIVEKIT: livekit } = process.env;
const servers = defaults.webServer;
if (!home || !web || !api || !livekit || !Array.isArray(servers) || !servers[0] || !servers[1]) {
  throw new Error("Run nub run test:phone from the repository root.");
}
const [apiServer, webServer] = servers;

export default defineConfig({
  testDir: "./test",
  testMatch: "**/phone.ts",
  outputDir: "./test-results/phone",
  timeout: 100_000,
  use: {
    ...defaults.use,
    baseURL: web,
    viewport: { width: 320, height: 720 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
    colorScheme: "light",
    launchOptions: {
      env: {
        HOME: home, XDG_CONFIG_HOME: home + "/.config", XDG_DATA_HOME: home + "/.local/share",
        XDG_CACHE_HOME: home + "/.cache", TMPDIR: home, PATH: process.env.PATH!,
      },
      args: ["--use-fake-device-for-media-stream", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    },
  },
  webServer: [
    {
      ...apiServer,
      url: api + "/country-room/suggestion",
      env: { ...apiServer.env, WEB_ORIGIN: web, LIVEKIT_URL: livekit },
    },
    {
      ...webServer,
      url: web,
      env: { ...webServer.env, NEXT_PUBLIC_API_URL: api },
    },
  ],
});
