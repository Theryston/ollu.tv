import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { holdReadiness } from "../../api/test/recorder-hold";
import { inspect, toneDurations } from "../../../packages/media-test/inspect";
import { enter } from "./match-helpers";
import { hears, supplyMicrophone, token } from "./call-helpers";

test("Voice preserves the 30-second recorder deadline across Match recovery and control transfer", async ({
  page, browser, baseURL, isMobile, context,
}, info) => {
  test.setTimeout(115_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  let release: (() => Promise<void>) | undefined;
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "PL", "CZ", "voice"),
      enter(peer, baseURL!, "pt-br", "CZ", "PL", "voice"),
    ]);
    const first = await token(page);
    const second = await token(peer);
    const recordings = () => recordingFor(first, second);
    await expect.poll(async () => (await recordings())[0]?.room_sid, { intervals: [50], timeout: 10_000 }).toBeTruthy();
    const [initial] = await recordings();
    release = await holdReadiness(initial!.room_sid!);
    await expect(page.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible({ timeout: 20_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("timer")).toHaveText("00:00");
      await expect(guest.locator("audio")).toHaveCount(0);
      if (isMobile) await guest.getByRole("button", { name: /Show chat|Mostrar chat/ }).click();
    }
    await page.getByRole("textbox").fill("Chat during startup");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Chat during startup");
    const retry = page.getByRole("button", { name: "Try call again" });
    const again = peer.getByRole("button", { name: "Tentar ligar de novo" });
    await expect(retry).toHaveCount(0);
    await expect(retry).toBeVisible({ timeout: 35_000 });
    expect(Date.now() - initial!.created_at.getTime()).toBeGreaterThanOrEqual(29_900);
    await expect(again).toBeVisible();
    // Reclaiming the Match must not renew the expired recorder deadline or
    // authorize a replacement room until one of the Guests explicitly retries.
    await context.setOffline(true);
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(again).toHaveCount(0);
    await context.setOffline(false);
    await expect(retry).toBeVisible({ timeout: 10_000 });
    await expect(again).toBeVisible();
    await expect(peer.getByRole("listitem")).toContainText("Chat during startup");
    await release();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/retry-${info.project.name}.png` });
      await peer.screenshot({ path: `${shots}/retry-dark-${info.project.name}.png` });
    }
    await expect.poll(async () => (await recordings())[0]?.status, { timeout: 20_000 }).toBe("incomplete");
    expect(await recordings()).toHaveLength(1);
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("timer")).toHaveText("00:00");
      expect(await guest.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    }
    const tab = await context.newPage();
    await supplyMicrophone(tab, true);
    await tab.goto("/en");
    await tab.getByRole("button", { name: "Take control" }).press("Enter");
    await expect(page.getByRole("button", { name: "Take control" })).toBeVisible();
    await expect(retry).toHaveCount(0);
    await expect(page.getByRole("textbox")).toHaveCount(0);
    const resume = tab.getByRole("button", { name: "Try call again" });
    await expect(resume).toBeVisible();
    if (isMobile) await tab.getByRole("button", { name: "Show chat" }).click();
    await expect(tab.getByRole("listitem")).toContainText("Chat during startup");
    expect(await tab.evaluate(() => !!window.syntheticMic)).toBe(false);
    expect(await recordings()).toHaveLength(1);
    await Promise.all([resume.press("Enter"), again.press("Space")]);
    await expect(tab.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="active"]')).toBeVisible();
    await Promise.all([expect.poll(() => hears(tab, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    await expect(peer.getByRole("listitem")).toContainText("Chat during startup");
    await expect(tab.getByRole("timer")).toHaveText(/00:0[3-9]/);
    await expect(page.locator("audio,video")).toHaveCount(0);
    expect(await page.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    await tab.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordings()).map(row => row.status),
      { timeout: 30_000 }).toEqual(["incomplete", "complete"]);
    const [paused, resumed] = await recordings();
    expect(resumed!.conversation_id).toBe(initial!.conversation_id);
    expect(resumed!.room_sid).not.toBe(initial!.room_sid);
    const before = info.outputPath("paused.ogg");
    const after = info.outputPath("resumed.ogg");
    await downloadRecording(paused!.object_key, before);
    await downloadRecording(resumed!.object_key, after);
    expect(toneDurations(before, [1200, 1600, 440, 880])).toEqual([0, 0, 0, 0]);
    inspect(after, false);
  } finally {
    await release?.();
    await peer.close();
  }
});
