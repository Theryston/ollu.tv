import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { downloadRecording, recordingFor, stopRecording } from "../../api/test/recorded-call";
import { inspect } from "../../../packages/media-test/inspect";
import { elapsed, hears, token } from "./call-helpers";
import { enter, holdAcknowledgments } from "./match-helpers";
import { expectMotion, expectVideoRecording, supplyVideo } from "./video-helpers";

function expectCleanComposite(path: string) {
  // During the moving bars every pixel in each 640×720 feed is red or blue.
  // Sample the full frame, including edges where chat and controls would appear.
  const pixels = execFileSync("ffmpeg", [
    "-v", "error", "-i", path, "-an", "-vf", "fps=2,format=rgb24,scale=64:36:flags=neighbor", "-f", "rawvideo", "-",
  ]);
  const frame = 64 * 36 * 3;
  let clean = 0;
  for (let start = 0; start < pixels.length; start += frame) {
    const red = pixels[start]! > 140;
    const blue = pixels[start + 2]! > 140;
    if (red === blue || pixels[start + 1]! > 50 || pixels[start + 32 * 3 + 1]! > 50) continue;
    const channel = red ? 0 : 2;
    if (pixels[start + 32 * 3 + 2 - channel]! < 140) continue;
    for (let offset = 0; offset < frame; offset += 3) {
      const primary = (offset / 3) % 64 < 32 ? channel : 2 - channel;
      const at = start + offset;
      if (pixels[at + primary]! < 140 || pixels[at + 1]! > 50 || pixels[at + 2 - primary]! > 50) {
        throw new Error("Unexpected overlay in the recorded camera feeds");
      }
    }
    clean++;
  }
  expect(clean).toBeGreaterThanOrEqual(3);
}

test("Video shows both live cameras and records the opening picture and sound of both Guests privately", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  test.setTimeout(90_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    const replies = await holdAcknowledgments(peer);
    await supplyVideo(page, true);
    await supplyVideo(peer, false);
    await enter(page, baseURL!, "en", "DK", "FI", "video");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await enter(peer, baseURL!, "pt-br", "FI", "DK", "video");
    await expect.poll(() => replies.length).toBe(1);
    for (const guest of [page, peer]) {
      expect(await guest.evaluate(() => !!window.syntheticMic || !!window.cameraRequested)).toBe(false);
    }
    replies.shift()!();
    await expect(page.locator('[data-call-stage][data-call-state="preparing"]')).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText("00:00");
    await expect(page.locator("[data-call-stage] button video")).toBeVisible();
    await expect(page.locator("[data-call-stage] > video")).toHaveCount(0);
    expect(await hears(page, 880)).toBe(false);
    const first = await token(page);
    const second = await token(peer);
    const recordings = () => recordingFor(first, second);
    if (isMobile) {
      await page.getByRole("button", { name: "Show chat" }).click();
      await peer.getByRole("button", { name: "Mostrar chat" }).click();
    }
    await page.getByRole("textbox").fill("Only in the chat window");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Only in the chat window");
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.locator('[data-call-stage][data-call-state="active"]')).toBeVisible();
    await expect(page.locator("[data-call-stage]")).not.toContainText(/recording/i);
    await expect(peer.locator("[data-call-stage]")).not.toContainText(/gravação|gravando/i);
    for (const guest of [page, peer]) expect(await guest.evaluate(() => window.frontCamera)).toBe(true);
    await Promise.all([
      expectMotion(page, "blue"), expectMotion(page, "red", true),
      expectMotion(peer, "red"), expectMotion(peer, "blue", true),
      expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true),
    ]);
    await expect(page.getByRole("timer")).toHaveText(/00:(?:0[4-9]|[1-5]\d)/, { timeout: 8_000 });
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/video-${info.project.name}.png` });
      await peer.screenshot({ path: `${shots}/video-dark-${info.project.name}.png` });
    }
    if (isMobile) {
      for (const guest of [page, peer]) {
        await guest.setViewportSize({ width: 720, height: 320 });
        await expect(guest.getByText("Only in the chat window", { exact: true })).toBeInViewport({ ratio: 1 });
      }
    }
    await page.getByRole("button", { name: "Next", exact: true }).click();
    for (const guest of [page, peer]) {
      await expect.poll(() => guest.evaluate(() => [window.syntheticCamera?.readyState, window.syntheticMic?.readyState]))
        .toEqual(["ended", "ended"]);
      await expect(guest.locator("video, audio")).toHaveCount(0);
    }
    await expect.poll(async () => (await recordings()).map(row => row.status), { timeout: 30_000 }).toEqual(["complete"]);
    const [file] = await recordings();
    expect(file!.object_key).toMatch(/\.mp4$/);
    const path = info.outputPath("Video.mp4");
    await downloadRecording(file!.object_key, path);
    inspect(path, true);
    expectCleanComposite(path);
    await expectVideoRecording([file!], [path], path);
  } finally {
    await peer.close();
  }
});

test("Video carries available devices independently and releases late permissions after Leave", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(70_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyVideo(page, true, "camera");
    await supplyVideo(peer, false, "mic");
    await Promise.all([
      enter(page, baseURL!, "en", "HU", "RO", "video"),
      enter(peer, baseURL!, "pt-br", "RO", "HU", "video"),
    ]);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expect(peer.getByText("Aguardando a câmera da outra pessoa", { exact: true })).toBeVisible();
    await expectMotion(page, "blue");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    expect(await hears(page, 880)).toBe(false);
    await expect(page.locator("[data-call-stage] button video")).toHaveCount(0);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await page.evaluate(() => window.allowCamera!());
    await peer.evaluate(() => window.allowMicrophone!());
    for (const guest of [page, peer]) {
      await expect.poll(() => guest.evaluate(() => [window.syntheticCamera?.readyState, window.syntheticMic?.readyState]))
        .toEqual(["ended", "ended"]);
      await expect(guest.locator("video, audio")).toHaveCount(0);
    }
  } finally {
    await peer.close();
  }
});

test("Video retires a late camera on recorder failure and restores the same call with paused time and preferences", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  test.setTimeout(100_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    await supplyVideo(page, true, "camera");
    await supplyVideo(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "BE", "NL", "video"),
      enter(peer, baseURL!, "pt-br", "NL", "BE", "video"),
    ]);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expectMotion(page, "blue");
    await expect(peer.getByText("Aguardando a câmera da outra pessoa", { exact: true })).toBeVisible();
    await page.evaluate(() => window.allowCamera!());
    await expectMotion(peer, "red");
    const devices = await Promise.all([page, peer].map(guest =>
      guest.evaluateHandle(() => [window.syntheticCamera!, window.syntheticMic!])));
    const first = await token(page);
    const second = await token(peer);
    const recordings = () => recordingFor(first, second);
    await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
    const joined = await elapsed(page);
    await expect.poll(() => elapsed(page), { timeout: 8_000 }).toBeGreaterThanOrEqual(joined + 4);
    await page.getByRole("button", { name: "Mute sound" }).click();
    await peer.getByRole("button", { name: "Denunciar", exact: true }).click();
    const report = peer.getByRole("dialog");
    await expect(report).toContainText("A chamada continua");
    await expect(report.getByRole("radio").first()).toBeVisible();
    await report.getByRole("button", { name: "Desligar câmera", exact: true }).click();
    if (process.env.OLLU_EVIDENCE_DIR) await peer.screenshot({ path: `${process.env.OLLU_EVIDENCE_DIR}/report-video-${info.project.name}.png` });
    await peer.keyboard.press("Escape");
    await expect(peer.getByRole("button", { name: "Ligar câmera", exact: true })).toBeEnabled();
    await expect(page.getByText("Camera off", { exact: true })).toBeVisible();
    const before = await elapsed(page);
    await stopRecording(first, second);
    await expect(page.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible({ timeout: 3_000 });
    const paused = await elapsed(page);
    expect(paused).toBeGreaterThanOrEqual(before);
    expect(paused).toBeLessThanOrEqual(before + 1);
    for (const input of devices) {
      await expect.poll(() => input.evaluate(tracks => tracks.map(track => track.readyState)), { timeout: 3_000 })
        .toEqual(["ended", "ended"]);
    }
    if (isMobile) {
      await page.getByRole("button", { name: "Show chat" }).click();
      await peer.getByRole("button", { name: "Mostrar chat" }).click();
    }
    await page.getByRole("textbox").fill("Still here during the pause");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Still here during the pause");
    expect(await elapsed(page)).toBe(paused);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    expect(await elapsed(page)).toBeGreaterThanOrEqual(paused);
    expect(await elapsed(page)).toBeLessThanOrEqual(paused + 1);
    await expect(peer.getByRole("button", { name: "Ligar câmera" })).toBeEnabled();
    await expect(page.locator("[data-call-stage] > video")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Unmute sound" })).toBeEnabled();
    expect(await hears(page, 880)).toBe(false);
    await peer.getByRole("button", { name: "Ligar câmera" }).click();
    await page.getByRole("button", { name: "Unmute sound" }).click();
    await Promise.all([
      expectMotion(page, "blue"), expectMotion(peer, "red"),
      expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true),
    ]);
    const talking = await elapsed(page);
    await expect.poll(() => elapsed(page), { timeout: 8_000 }).toBeGreaterThanOrEqual(talking + 3);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordings()).map(row => row.status),
      { timeout: 30_000 }).toEqual(["incomplete", "complete"]);
    const [prior, resumed] = await recordings();
    expect(resumed!.conversation_id).toBe(prior!.conversation_id);
    expect(resumed!.room_sid).not.toBe(prior!.room_sid);
    expect(prior!.retired_at!.getTime()).toBeLessThanOrEqual(resumed!.created_at.getTime());
    expect(Number(resumed!.elapsed_ms)).toBeGreaterThan(Number(prior!.elapsed_ms));
    const paths: string[] = [];
    for (const segment of [prior!, resumed!]) {
      const path = info.outputPath(segment.status + ".mp4");
      await downloadRecording(segment.object_key, path);
      inspect(path, true);
      expectCleanComposite(path);
      paths.push(path);
    }
    const output = info.outputPath("conversation.mp4");
    await expectVideoRecording([prior!, resumed!], paths, output);
    expectCleanComposite(output);
  } finally {
    await peer.close();
  }
});
