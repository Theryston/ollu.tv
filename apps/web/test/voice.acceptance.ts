import { expect, test, type Page } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { inspect } from "../../../packages/media-test/inspect";
import { enter, holdAcknowledgments } from "./match-helpers";

declare global {
  interface Window {
    syntheticMic?: MediaStreamTrack;
    cameraRequested?: boolean;
  }
}

async function supplyMicrophone(page: Page, first: boolean) {
  await page.addInitScript((first) => {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.video) window.cameraRequested = true;
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      const volume = context.createGain();
      volume.gain.value = 0.25;
      tone.connect(volume).connect(destination);
      window.syntheticMic = destination.stream.getAudioTracks()[0];
      // Start the 400 ms marker when this source actually enters WebRTC.
      const replace = RTCRtpSender.prototype.replaceTrack;
      RTCRtpSender.prototype.replaceTrack = async function (track) {
        await replace.call(this, track);
        if (track === window.syntheticMic) {
          tone.frequency.value = first ? 1200 : 1600;
          tone.frequency.setValueAtTime(first ? 440 : 880, context.currentTime + 0.4);
          tone.start();
        }
      };
      return destination.stream;
    };
  }, first);
}

async function hears(page: Page, target: number) {
  return page.evaluate(async target => {
    const audio = document.querySelector("audio");
    if (!audio || audio.muted || audio.paused || !(audio.srcObject instanceof MediaStream)) return false;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(audio.srcObject).connect(analyser);
    await new Promise(resolve => setTimeout(resolve, 150));
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const peak = Math.max(...spectrum);
    const hz = spectrum.indexOf(peak) * context.sampleRate / analyser.fftSize;
    await context.close();
    return peak > -50 && Math.abs(hz - target) < 30;
  }, target);
}

async function token(page: Page) {
  return (await page.context().cookies()).find(cookie => cookie.name === "ollu.guest")!.value;
}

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
    await expect(page.getByText("Preparing recording", { exact: true })).toBeVisible();
    await expect(peer.getByText("Preparando gravação", { exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText("00:00");
    expect(await hears(page, 880)).toBe(false);
    const keys = await Promise.all([token(page), token(peer)]);
    const recordings = () => recordingFor(keys[0]!, keys[1]!);
    await expect(page.getByText("Recording", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(peer.getByText("Gravando", { exact: true })).toBeVisible();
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
