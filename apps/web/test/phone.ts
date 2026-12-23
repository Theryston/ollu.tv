import { expect, type Page } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { inspect } from "../../../packages/media-test/inspect";
import { hears, token } from "./call-helpers";
import { callTest } from "./call-test";
import { enter } from "./match-helpers";
import { expectMotion, supplyVideo } from "./video-helpers";

function observeTransport(page: Page) {
  const seen = { web: false, api: false, socket: false, livekit: false, insecure: false };
  page.on("response", async response => {
    const origin = new URL(response.url()).origin;
    const tls = await response.securityDetails().catch(() => null);
    if (!response.ok() || tls?.issuer !== "Ollu temporary QA root" || !tls.protocol?.startsWith("TLS")) return;
    if (origin === process.env.OLLU_PHONE_WEB) seen.web = true;
    if (origin === process.env.OLLU_PHONE_API) seen.api = true;
  });
  page.on("request", request => {
    if (request.url().startsWith("http:")) seen.insecure = true;
  });
  page.on("websocket", socket => {
    const url = new URL(socket.url());
    if (url.protocol !== "wss:") seen.insecure = true;
    socket.on("framereceived", () => {
      if (url.origin === process.env.OLLU_PHONE_API?.replace("https:", "wss:") && url.pathname.startsWith("/socket.io/")) seen.socket = true;
      if (url.origin === process.env.OLLU_PHONE_LIVEKIT && url.pathname.startsWith("/rtc")) seen.livekit = true;
    });
  });
  return seen;
}

callTest("two emulated phones use trusted HTTPS and WSS throughout a recorded Video call", async ({
  browser, page, baseURL,
}, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), isMobile: true, hasTouch: true, locale: "pt-BR", colorScheme: "dark", reducedMotion: "reduce",
  });
  const guests = [page, peer];
  const transports = guests.map(observeTransport);
  try {
    await supplyVideo(page, true);
    await supplyVideo(peer, false);
    await enter(page, baseURL!, "en", "DK", "FI", "video");
    await enter(peer, baseURL!, "pt-br", "FI", "DK", "video");
    const first = await token(page);
    const second = await token(peer);
    expect(first !== second).toBe(true);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="active"]')).toBeVisible();
    await Promise.all([
      expectMotion(page, "blue"), expectMotion(peer, "red"), expectMotion(page, "red", true), expectMotion(peer, "blue", true),
      expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true),
    ]);
    await page.getByRole("button", { name: "Show chat" }).tap();
    await peer.getByRole("button", { name: "Mostrar chat" }).tap();
    const message = "Synthetic call on HTTPS";
    await page.getByRole("textbox").fill(message);
    await page.getByRole("button", { name: "Send", exact: true }).tap();
    for (const [width, height] of [[320, 720], [720, 320]] as const) {
      for (const guest of guests) {
        await guest.setViewportSize({ width, height });
        expect(await guest.evaluate(() => [isSecureContext, navigator.maxTouchPoints > 0, innerWidth])).toEqual([true, true, width]);
        await expect(guest.getByText(message, { exact: true })).toBeInViewport({ ratio: 1 });
        await guest.screenshot({ path: info.outputPath(`phone-${width}-${guest === page ? "en" : "pt"}.png`) });
      }
    }
    await Promise.all([expectMotion(page, "blue"), expectMotion(peer, "red")]);
    for (const seen of transports) {
      await expect.poll(() => seen).toEqual({ web: true, api: true, socket: true, livekit: true, insecure: false });
    }
    console.log(JSON.stringify({ chromium: browser.version(), transports }));
    await expect(page.getByRole("timer")).toHaveText(/00:(?:0[4-9]|[1-5]\d)/, { timeout: 8_000 });
    await page.getByRole("button", { name: "Next", exact: true }).tap();
    for (const guest of guests) {
      await expect.poll(() => guest.evaluate(() => [window.syntheticCamera?.readyState, window.syntheticMic?.readyState]))
        .toEqual(["ended", "ended"]);
    }
    const recordings = () => recordingFor(first, second);
    await expect.poll(async () => (await recordings()).map(row => row.status), { timeout: 30_000 }).toEqual(["complete"]);
    const [recording] = await recordings();
    const path = info.outputPath("phone-https.mp4");
    await downloadRecording(recording!.object_key, path);
    inspect(path, true);
  } finally {
    await peer.close();
  }
});
