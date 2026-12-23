import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { enter } from "./match-helpers";
import { hears, supplyMicrophone, token } from "./call-helpers";

test("Voice controls change outgoing audio and local sound independently of recording", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(90_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "NL", "BE", "voice"),
      enter(peer, baseURL!, "pt-br", "BE", "NL", "voice"),
    ]);
    const first = await token(page);
    const second = await token(peer);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await expect.poll(() => hears(page, 880)).toBe(true);
    await expect(peer.getByRole("img", { name: "A outra pessoa está falando" })).toBeVisible();

    const mute = page.getByRole("button", { name: "Mute microphone" });
    const beforeMute = await page.evaluateHandle(() => window.syntheticMic!);
    await mute.press("Enter");
    await expect.poll(() => beforeMute.evaluate(track => track.readyState)).toBe("ended");
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    await expect(peer.getByRole("img", { name: "A outra pessoa está em silêncio" })).toBeVisible();
    await expect.poll(() => hears(peer, 440)).toBe(false);
    // A distinct, otherwise unused frequency would expose any leak during mute.
    await page.evaluate(() => window.setTone!(2400));
    await expect.poll(() => hears(page, 880)).toBe(true);
    expect(await hears(peer, 2400)).toBe(false);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/muted-${info.project.name}.png` });
    // Keep the previous source on the mute marker across the entire boundary.
    await page.getByRole("button", { name: "Unmute microphone" }).press("Space");
    await expect.poll(() => hears(peer, 440)).toBe(true);

    await peer.getByRole("button", { name: "Silenciar áudio" }).press("Enter");
    await expect.poll(() => hears(peer, 440)).toBe(false);
    // This marker must reach storage even when the listener silences playback.
    await page.evaluate(async () => {
      window.setTone!(3000);
      await new Promise(resolve => setTimeout(resolve, 400));
    });
    await expect.poll(() => hears(page, 880)).toBe(true);
    expect(await hears(peer, 3000)).toBe(false);
    await page.evaluate(() => window.setTone!(440));
    await peer.getByRole("button", { name: "Ativar áudio" }).press("Space");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordingFor(first, second))[0]?.status, { timeout: 30_000 }).toBe("complete");
    const [file] = await recordingFor(first, second);
    const path = info.outputPath("Voice-controls.ogg");
    await downloadRecording(file!.object_key, path);
    const [muted, silenced] = toneDurations(path, [2400, 3000]);
    expect(muted).toBe(0);
    expect(silenced).toBeGreaterThanOrEqual(180);
  } finally {
    await peer.close();
  }
});

test("receive-only Guests can retry, keep their choices through Next, and start fresh after leaving", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(135_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await page.addInitScript(() => { window.noMicrophone = true; });
    await supplyMicrophone(peer, false, true);
    await Promise.all([
      enter(page, baseURL!, "en", "FI", "DK", "voice"),
      enter(peer, baseURL!, "pt-br", "DK", "FI", "voice"),
    ]);
    const recording = page.locator('[data-call-stage][data-call-state="active"]');
    await expect(recording).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Your microphone is unavailable")).toBeVisible();
    await expect(peer.getByText("Microfone da outra pessoa indisponível")).toBeVisible();
    await expect(page.getByText("Waiting for partner’s microphone")).toBeVisible();
    await expect(peer.getByText("Aguardando seu microfone")).toBeVisible();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/retry-${info.project.name}.png` });
    await page.evaluate(() => { window.noMicrophone = false; });
    await page.getByRole("button", { name: "Retry microphone" }).press("Enter");
    await expect.poll(() => hears(peer, 440), { timeout: 10_000 }).toBe(true);
    expect(await hears(page, 880)).toBe(false);

    await page.getByRole("button", { name: "Mute microphone" }).click();
    await peer.getByRole("button", { name: "Silenciar microfone" }).click();
    await page.getByRole("button", { name: "Mute sound" }).click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Aguardando alguém novo" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    await expect(recording).toBeVisible({ timeout: 50_000 });
    await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeEnabled();
    await expect(peer.getByRole("button", { name: "Ativar microfone" })).toBeEnabled();
    expect(await page.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    // Grant the old prompt only after the second Match, while still muted.
    await peer.evaluate(() => window.allowMicrophone!());
    await expect.poll(() => peer.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    await peer.getByRole("button", { name: "Ativar microfone" }).click();
    await expect(page.getByRole("img", { name: "Partner speaking" })).toBeVisible({ timeout: 10_000 });
    expect(await hears(page, 880)).toBe(false);
    await expect(page.getByRole("button", { name: "Unmute sound" })).toBeEnabled();

    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await peer.getByRole("button", { name: "Cancelar", exact: true }).click();
    await page.getByRole("button", { name: "Start chatting" }).click();
    await peer.getByRole("button", { name: "Começar a conversar" }).click();
    await expect(recording).toBeVisible({ timeout: 50_000 });
    await expect.poll(() => hears(page, 880)).toBe(true);
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await peer.close();
  }
});

test("Cancel during an accepted automatic restart restores default controls on the next call", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(85_000);
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  const next = await browser.newPage({ reducedMotion: "reduce" });
  const restart = Promise.withResolvers<void>();
  const accepted = Promise.withResolvers<void>();
  try {
    await page.routeWebSocket(url => url.pathname === "/socket.io/", route => {
      const server = route.connectToServer();
      let starts = 0;
      let pending = "";
      route.onMessage(packet => {
        if (typeof packet === "string" && packet.includes('"action":"start"') && ++starts === 2) {
          pending = `43${/^42(\d+)/.exec(packet)![1]}[`;
        }
        server.send(packet);
      });
      server.onMessage(async packet => {
        if (pending && typeof packet === "string" && packet.startsWith(pending)) {
          expect(packet).toContain('"ok":true');
          accepted.resolve();
          await restart.promise;
        }
        route.send(packet);
      });
    });
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await supplyMicrophone(next, false);
    await Promise.all([
      enter(page, baseURL!, "en", "CR", "PA", "voice"),
      enter(peer, baseURL!, "en", "PA", "CR", "voice"),
    ]);
    const active = page.locator('[data-call-stage][data-call-state="active"]');
    await expect(active).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: "Mute microphone", exact: true }).click();
    await page.getByRole("button", { name: "Mute sound", exact: true }).click();
    await peer.getByRole("button", { name: "Leave", exact: true }).click();
    await accepted.promise;
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    restart.resolve();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await Promise.all([
      page.getByRole("button", { name: "Start chatting" }).click(),
      enter(next, baseURL!, "en", "PA", "CR", "voice"),
    ]);
    await expect(active).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Mute microphone", exact: true })).toBeEnabled();
    await expect(page.getByRole("button", { name: "Mute sound", exact: true })).toBeEnabled();
    await expect.poll(() => hears(page, 880)).toBe(true);
    await expect.poll(() => hears(next, 440)).toBe(true);
  } finally {
    restart.resolve();
    await peer.close();
    await next.close();
  }
});
