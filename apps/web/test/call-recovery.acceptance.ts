import { expect, test, type Page } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { hears, supplyMicrophone, token } from "./call-helpers";
import { enter } from "./match-helpers";

async function elapsed(page: Page) {
  const [minutes, seconds] = (await page.getByRole("timer").innerText()).split(":").map(Number);
  return minutes! * 60 + seconds!;
}

test("voice resumes the same Conversation with paused time and no draft replay", async ({
  page, browser, baseURL, context, isMobile,
}, info) => {
  test.setTimeout(100_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "MX", "CA", "voice"),
      enter(peer, baseURL!, "pt-br", "CA", "MX", "voice"),
    ]);
    const first = await token(page);
    const second = await token(peer);
    const recordings = () => recordingFor(first, second);
    if (isMobile) {
      await page.getByRole("button", { name: "Show chat" }).click();
      await peer.getByRole("button", { name: "Mostrar chat" }).click();
    }
    const send = page.getByRole("button", { name: "Send", exact: true });
    const draft = page.getByRole("textbox");
    await draft.fill("First message");
    await send.click();
    await expect(peer.getByRole("listitem")).toContainText("First message");
    await draft.fill("Still here");
    const live = page.getByText("Recording", { exact: true });
    await expect(live).toBeVisible({ timeout: 30_000 });
    await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    await expect.poll(() => elapsed(page)).toBeGreaterThanOrEqual(2);
    await page.getByRole("button", { name: "Mute microphone" }).click();
    await page.getByRole("button", { name: "Mute sound" }).click();
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    const before = await elapsed(page);
    await context.setOffline(true);
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    const paused = await elapsed(page);
    expect(paused).toBeGreaterThanOrEqual(before);
    await expect(page.getByText("Recording paused", { exact: true })).toBeVisible();
    await expect(peer.getByText("Gravação pausada", { exact: true })).toBeVisible();
    for (const guest of [page, peer]) {
      await expect(guest.locator("audio")).toHaveCount(0);
      await expect.poll(() => guest.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
      await expect(guest.getByRole("listitem")).toContainText("First message");
    }
    await expect(draft).toHaveValue("Still here");
    await expect(send).toBeDisabled();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/reconnecting-voice-${info.project.name}.png` });
    await context.setOffline(false);
    await expect(send).toBeEnabled({ timeout: 10_000 });
    await expect(draft).toHaveValue("Still here");
    await expect(draft).toBeEditable();
    expect(await elapsed(page)).toBeGreaterThanOrEqual(paused);
    await expect(live).toBeVisible({ timeout: 30_000 });
    expect(await elapsed(page)).toBeLessThanOrEqual(paused + 1);
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    expect(await hears(page, 880)).toBe(false);
    expect(await hears(peer, 440)).toBe(false);
    await page.getByRole("button", { name: "Unmute microphone" }).click();
    await page.getByRole("button", { name: "Unmute sound" }).click();
    await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    await expect(peer.getByRole("listitem")).toHaveCount(1);
    await send.click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toHaveCount(2);
      await expect(guest.getByRole("listitem")).toContainText(["First message", "Still here"]);
      await expect(guest.locator("audio")).toHaveCount(1);
      await expect.poll(() => elapsed(guest)).toBeGreaterThan(paused);
    }
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordings()).map(row => row.status),
      { timeout: 30_000 }).toEqual(["complete", "complete"]);
    const [initial, resumed] = await recordings();
    expect(resumed!.conversation_id).toBe(initial!.conversation_id);
    expect(resumed!.room_sid).not.toBe(initial!.room_sid);
    expect(Number(resumed!.elapsed_ms)).toBeGreaterThan(Number(initial!.elapsed_ms));
    for (const segment of [initial!, resumed!]) {
      const path = info.outputPath(segment.id + ".ogg");
      await downloadRecording(segment.object_key, path);
      for (const duration of toneDurations(path, [440, 880])) expect(duration).toBeGreaterThan(0);
    }
  } finally {
    await peer.close();
  }
});
