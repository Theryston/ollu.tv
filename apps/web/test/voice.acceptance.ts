import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { downloadRecording, recordingFor, stopRecording } from "../../api/test/recorded-call";
import { inspect, toneDurations } from "../../../packages/media-test/inspect";
import { enter, holdAcknowledgments } from "./match-helpers";
import { hears, supplyMicrophone, token } from "./call-helpers";

test("Voice waits for recording, plays both microphones and archives both opening signals after Next", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(90_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    const replies = await holdAcknowledgments(peer);
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await enter(page, baseURL!, "en", "NO", "SE", "voice");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    expect(await page.evaluate(() => !!window.syntheticMic)).toBe(false);
    await enter(peer, baseURL!, "pt-br", "SE", "NO", "voice");
    await expect.poll(() => replies.length).toBe(1);
    for (const guest of [page, peer]) {
      expect(await guest.evaluate(() => !!window.syntheticMic || !!window.cameraRequested)).toBe(false);
    }
    replies.shift()!();
    await expect(page.locator('[data-call-stage][data-call-state="preparing"]')).toBeVisible();
    await expect(peer.locator('[data-call-stage][data-call-state="preparing"]')).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText("00:00");
    expect(await hears(page, 880)).toBe(false);
    const keys = await Promise.all([token(page), token(peer)]);
    const recordings = () => recordingFor(keys[0]!, keys[1]!);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="active"]')).toBeVisible();
    await expect(page.locator("[data-call-stage]")).not.toContainText(/recording/i);
    await expect(peer.locator("[data-call-stage]")).not.toContainText(/gravação|gravando/i);
    await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    await expect(page.getByRole("timer")).toHaveText(/00:0[3-9]/, { timeout: 8_000 });
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/recording-${info.project.name}.png` });
      await peer.screenshot({ path: `${shots}/recording-dark-${info.project.name}.png` });
    }
    await page.getByRole("button", { name: "Next", exact: true }).click();
    for (const guest of [page, peer]) {
      await expect.poll(() => guest.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
      expect(await guest.evaluate(() => !!window.cameraRequested)).toBe(false);
      await expect(guest.locator("audio")).toHaveCount(0);
    }
    await expect.poll(async () => (await recordings()).map(row => row.status), { timeout: 30_000 }).toEqual(["complete"]);
    const [file] = await recordings();
    expect(Number(file!.elapsed_ms)).toBeGreaterThanOrEqual(3_000);
    const path = info.outputPath("Voice.ogg");
    await downloadRecording(file!.object_key, path);
    inspect(path, false);
  } finally {
    await peer.close();
  }
});

test("an unanswered microphone permits listening and both Guests recover after a recording interruption", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  test.setTimeout(90_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true, true);
    await supplyMicrophone(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "EE", "LV", "voice"),
      enter(peer, baseURL!, "pt-br", "LV", "EE", "voice"),
    ]);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hears(page, 880)).toBe(true);
    expect(await hears(peer, 440)).toBe(false);
    await page.evaluate(() => window.allowMicrophone!());
    await expect.poll(() => hears(peer, 440), { timeout: 8_000 }).toBe(true);
    const first = await token(page);
    const second = await token(peer);
    const devices = await Promise.all([page, peer].map(guest => guest.evaluateHandle(() => window.syntheticMic!)));
    await expect(page.getByRole("timer")).toHaveText(/00:0[3-9]/);
    await page.getByRole("button", { name: "Mute microphone" }).click();
    await page.getByRole("button", { name: "Report", exact: true }).click();
    const report = page.getByRole("dialog");
    await expect(report).toContainText("The call continues");
    await expect(report.getByRole("radio").first()).toBeVisible();
    await report.getByRole("button", { name: "Mute sound", exact: true }).click();
    if (process.env.OLLU_EVIDENCE_DIR) await page.screenshot({ path: `${process.env.OLLU_EVIDENCE_DIR}/report-voice-${info.project.name}.png` });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Unmute sound", exact: true })).toBeEnabled();
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    await stopRecording(first, second);
    await expect(page.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible({ timeout: 3_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible();
    const timer = await page.getByRole("timer").innerText();
    for (const device of devices) await expect.poll(() => device.evaluate(track => track.readyState)).toBe("ended");
    for (const guest of [page, peer]) {
      await expect(guest.locator("audio")).toHaveCount(0);
      if (isMobile) await guest.getByRole("button", { name: /Show chat|Mostrar chat/ }).click();
    }
    await page.getByRole("textbox").fill("Can we still chat?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Can we still chat?");
    await expect(page.getByRole("timer")).toHaveText(timer);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/interrupted-${info.project.name}.png` });
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="active"]')).toBeVisible();
    await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
    expect(await hears(peer, 440)).toBe(false);
    expect(await hears(page, 880)).toBe(false);
    await page.getByRole("button", { name: "Unmute microphone" }).click();
    await page.getByRole("button", { name: "Unmute sound" }).click();
    await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    await expect(page.getByRole("timer")).not.toHaveText(timer);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordingFor(first, second)).map(row => row.status),
      { timeout: 30_000 }).toEqual(["incomplete", "complete"]);
    const [prior, resumed] = await recordingFor(first, second);
    expect(resumed!.conversation_id).toBe(prior!.conversation_id);
    expect(Number(resumed!.elapsed_ms)).toBeGreaterThan(Number(prior!.elapsed_ms));
    for (const segment of [prior!, resumed!]) {
      const path = info.outputPath(segment.status + ".ogg");
      await downloadRecording(segment.object_key, path);
      for (const duration of toneDurations(path, [440, 880])) expect(duration).toBeGreaterThan(0);
    }
  } finally {
    await peer.close();
  }
});

test("a failed call download offers a retry while the Match and chat stay available", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.setTimeout(50_000);
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    let blocked = true;
    await page.route(/\/chunks\/[^/]*livekit-client[^/]*\.js(\?|$)/, route =>
      blocked ? route.abort("connectionreset") : route.continue());
    await Promise.all([
      enter(page, baseURL!, "en", "PE", "UY", "voice"),
      enter(peer, baseURL!, "pt-br", "UY", "PE", "voice"),
    ]);
    const retry = page.getByRole("button", { name: "Try call again" });
    await expect(retry).toBeVisible({ timeout: 10_000 });
    if (isMobile) await page.getByRole("button", { name: "Show chat" }).click();
    await page.getByRole("textbox").fill("Keep this draft");
    blocked = false;
    await retry.press("Enter");
    await expect(retry).toHaveCount(0);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("textbox")).toHaveValue("Keep this draft");
  } finally {
    await peer.close();
  }
});
