import { expect, test } from "@playwright/test";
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
    await expect(page.getByText("Recording", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await expect.poll(() => hears(page, 880)).toBe(true);
    await expect(peer.getByRole("img", { name: "A outra pessoa está falando" })).toBeVisible();

    const mute = page.getByRole("button", { name: "Mute microphone" });
    await mute.press("Enter");
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    await expect(peer.getByRole("img", { name: "A outra pessoa está em silêncio" })).toBeVisible();
    await expect.poll(() => hears(peer, 440)).toBe(false);
    // A distinct, otherwise unused frequency would expose any leak during mute.
    await page.evaluate(() => window.setTone!(2400));
    await expect.poll(() => hears(page, 880)).toBe(true);
    expect(await hears(peer, 2400)).toBe(false);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/muted-${info.project.name}.png` });
    await page.evaluate(() => window.setTone!(440));
    await page.getByRole("button", { name: "Unmute microphone" }).press("Space");
    await expect.poll(() => hears(peer, 440)).toBe(true);

    await peer.getByRole("button", { name: "Silenciar áudio" }).press("Enter");
    await expect.poll(() => hears(peer, 440)).toBe(false);
    // This marker must reach storage even when the listener silences playback.
    await page.evaluate(async () => {
      window.setTone!(1080);
      await new Promise(resolve => setTimeout(resolve, 400));
    });
    await expect.poll(() => hears(page, 880)).toBe(true);
    expect(await hears(peer, 1080)).toBe(false);
    await page.evaluate(() => window.setTone!(440));
    await peer.getByRole("button", { name: "Ativar áudio" }).press("Space");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordingFor(first, second))[0]?.status, { timeout: 30_000 }).toBe("complete");
    const [file] = await recordingFor(first, second);
    const path = info.outputPath("Voice-controls.ogg");
    await downloadRecording(file!.object_key, path);
    const [muted, silenced] = toneDurations(path, [2400, 1080]);
    expect(muted).toBe(0);
    expect(silenced).toBeGreaterThanOrEqual(180);
  } finally {
    await peer.close();
  }
});
