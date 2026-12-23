import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { hears, token } from "./call-helpers";
import { enter } from "./match-helpers";
import { checkPositioning } from "./self-view-helpers";
import { expectMotion, supplyVideo } from "./video-helpers";

test("Video Guests can retry an unavailable camera without interrupting audio", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  test.setTimeout(75_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyVideo(page, true);
    await page.addInitScript(() => { window.noCamera = true; });
    await supplyVideo(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "IE", "LT", "video"),
      enter(peer, baseURL!, "pt-br", "LT", "IE", "video"),
    ]);
    await expect(page.getByText("Your camera is unavailable")).toBeVisible({ timeout: 15_000 });
    await expect(peer.getByText("Câmera da outra pessoa indisponível")).toBeVisible();
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await expectMotion(page, "blue");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/retry-${info.project.name}.png` });
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.evaluate(() => { window.noCamera = false; });
    await page.getByRole("button", { name: "Retry camera" }).press("Enter");
    await expectMotion(peer, "red");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    const tile = page.getByRole("button", { name: /^Move your camera/ });
    await checkPositioning(page, tile, isMobile, "Lithuania");
    if (isMobile) {
      // Keep chat open as the frame moves from above chat to beside it.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize({ width: 560, height: 320 });
      await expect(tile).toBeInViewport({ ratio: 1 });
      const frame = await page.locator("[data-call-stage]").boundingBox();
      const corner = await tile.boundingBox();
      const status = await page.getByRole("timer").boundingBox();
      expect(corner!.x + corner!.width).toBeCloseTo(frame!.x + frame!.width - 10, 0);
      expect(corner!.y).toBeCloseTo(frame!.y + 10, 0);
      expect(status!.x + status!.width).toBeLessThan(corner!.x);
      await expectMotion(page, "red", true);
      await expectMotion(page, "blue");
    }
    if (shots) await page.screenshot({ path: shots + "/corner-" + info.project.name + ".png" });
    await page.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await peer.close();
  }
});

// Sample each side of the recording in time order. Either Guest can arrive first.
function checkCameraRecording(path: string) {
  const frames = execFileSync("ffmpeg", [
    "-v", "error", "-i", path, "-an", "-vf", "format=rgb24,scale=2:1:flags=neighbor", "-f", "rawvideo", "-",
  ]);
  const timeline: string[] = [];
  for (let i = 0; i < frames.length; i += 6) {
    const colors = [i, i + 3].map(offset =>
      [...frames.subarray(offset, offset + 3)].map(value => Number(value > 140)).join(""),
    );
    const other = colors.indexOf("001");
    if (other !== -1) timeline.push(colors[1 - other]!);
  }
  const pictures = timeline.map(color => ({ "100": "F", "000": "-", "010": "R" })[color] ?? ".").join("");
  // Front, off, front, rear, front while the other camera remains visible.
  expect(pictures).toMatch(/F{3,}.*-{5,}.*F{3,}.*R{3,}.*F{3,}/);
  const [offTone, partner] = toneDurations(path, [2400, 880]);
  expect(offTone).toBeGreaterThanOrEqual(180);
  expect(partner).toBeGreaterThanOrEqual(1500);
}

test("Video can turn off, resume and switch cameras in the received and recorded media", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  test.setTimeout(90_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await supplyVideo(page, true);
    await supplyVideo(peer, false);
    await Promise.all([
      enter(page, baseURL!, "en", "DK", "IE", "video"),
      enter(peer, baseURL!, "pt-br", "IE", "DK", "video"),
    ]);
    const first = await token(page);
    const second = await token(peer);
    await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
    await Promise.all([expectMotion(page, "blue"), expectMotion(peer, "red")]);
    // Keep reading the actual remote track after the UI hides it.
    const received = await peer.locator("[data-call-stage] > video").evaluateHandle(async (view: HTMLVideoElement) => {
      const player = document.createElement("video");
      player.muted = true;
      player.srcObject = view.srcObject;
      await player.play();
      return player;
    });
    const front = await page.evaluateHandle(() => window.syntheticCamera!);
    const off = page.getByRole("button", { name: "Turn off camera" });
    await expect(off).toBeEnabled();
    if (isMobile) await off.tap();
    else await off.press("Space");
    await expect(page.getByText("Your camera is off")).toBeVisible();
    expect(await front.evaluate(input => input.readyState)).toBe("ended");
    await expect(peer.getByText("Câmera desligada", { exact: true })).toBeVisible();
    await expect.poll(() => received.evaluate(player => {
      const ctx = document.createElement("canvas").getContext("2d")!;
      ctx.drawImage(player, 0, 0, 1, 1);
      return Math.max(...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    })).toBeLessThan(30);
    await page.evaluate(() => window.setTone!(2400));
    await expect.poll(() => hears(peer, 2400)).toBe(true);
    await expectMotion(page, "blue");
    await expect.poll(() => hears(page, 880)).toBe(true);
    await page.evaluate(() => window.setTone!(440));
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: shots + "/off-" + info.project.name + ".png" });
    await page.getByRole("button", { name: "Turn on camera" }).click();
    await expectMotion(peer, "red");
    const current = await page.evaluateHandle(() => window.syntheticCamera!);
    const rear = page.getByRole("button", { name: "Switch to rear camera" });
    if (isMobile) await rear.tap();
    else await rear.press("Enter");
    await Promise.all([expectMotion(page, "green", true), expectMotion(peer, "green")]);
    expect(await current.evaluate(input => input.readyState)).toBe("ended");
    const previous = await page.evaluateHandle(() => window.syntheticCamera!);
    if (shots) await page.screenshot({ path: shots + "/rear-" + info.project.name + ".png" });
    await page.getByRole("button", { name: "Switch to front camera" }).click();
    await expectMotion(peer, "red");
    expect(await previous.evaluate(input => input.readyState)).toBe("ended");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(async () => (await recordingFor(first, second))[0]?.status, { timeout: 30_000 }).toBe("complete");
    const [file] = await recordingFor(first, second);
    const path = info.outputPath("Camera.mp4");
    await downloadRecording(file!.object_key, path);
    checkCameraRecording(path);
  } finally {
    await peer.close();
  }
});

test("Video remembers the camera, microphone and sound with new partners until returning home", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(110_000);
  await supplyVideo(page, true);
  await enter(page, baseURL!, "en", "LT", "IE", "video");
  for (const match of [1, 2, 3]) {
    const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
    try {
      await enterVideoPartner();
      if (match === 1) {
        await page.getByRole("button", { name: "Switch to rear camera" }).click();
        await expectMotion(peer, "green");
        await page.getByRole("button", { name: "Turn off camera" }).click();
        await page.getByRole("button", { name: "Mute microphone" }).click();
        await page.getByRole("button", { name: "Mute sound" }).click();
        await page.getByRole("button", { name: "Next", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
        await expect.poll(() => page.evaluate(() => [window.syntheticCamera?.readyState, window.syntheticMic?.readyState]))
          .toEqual(["ended", "ended"]);
      } else if (match === 2) {
        await expect(page.getByRole("button", { name: "Turn on camera" })).toBeEnabled();
        expect(await page.evaluate(() => [window.syntheticCamera?.readyState, window.syntheticMic?.readyState]))
          .toEqual(["ended", "ended"]);
        await expect(peer.getByText("Câmera desligada", { exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: "Unmute microphone" })).toBeEnabled();
        await expect(page.getByRole("button", { name: "Unmute sound" })).toBeEnabled();
        await page.getByRole("button", { name: "Turn on camera" }).click();
        await expectMotion(peer, "green");
        expect(await hears(peer, 440)).toBe(false);
        expect(await hears(page, 880)).toBe(false);
        await page.getByRole("button", { name: "Turn off camera" }).click();
        await page.getByRole("button", { name: "Leave", exact: true }).click();
        await peer.getByRole("button", { name: "Cancelar", exact: true }).click();
        await page.getByRole("button", { name: "Start chatting" }).click();
      } else {
        await expectMotion(peer, "red");
        await expect.poll(() => hears(peer, 440)).toBe(true);
        await expect.poll(() => hears(page, 880)).toBe(true);
        await page.getByRole("button", { name: "Leave", exact: true }).click();
      }
    } finally {
      await peer.close();
    }

    async function enterVideoPartner() {
      await supplyVideo(peer, false);
      await enter(peer, baseURL!, "pt-br", "IE", "LT", "video");
      await expect(page.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
      await expectMotion(page, "blue");
    }
  }
});
