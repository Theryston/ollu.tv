import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { AccessToken, EgressClient, RoomServiceClient } from "livekit-server-sdk";
import type { Room } from "livekit-client";

declare global {
  interface Window {
    LivekitClient: typeof import("livekit-client");
    room: Room;
  }
}

const key = "ollulocal";
const secret = "synthetic-ollu-livekit-only-development";
const url = "ws://127.0.0.1:17880";
export const rooms = new RoomServiceClient(url, key, secret);
export const egress = new EgressClient(url, key, secret);

async function connect(browser: Browser, name: string, identity: string) {
  const page = await browser.newPage();
  await page.addScriptTag({ path: createRequire(import.meta.url).resolve("livekit-client") });
  const access = new AccessToken(key, secret, { identity, ttl: "60s" });
  access.addGrant({
    room: name, roomJoin: true, canSubscribe: true, canPublish: false, canPublishData: false,
  });
  await page.evaluate(async ({ url, jwt }) => {
    window.room = new window.LivekitClient.Room();
    window.room.on(window.LivekitClient.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === "audio") document.body.append(track.attach());
    });
    await window.room.connect(url, jwt);
  }, { url, jwt: await access.toJwt() });
  return page;
}

export async function withPeers(run: (name: string, pages: Page[], sid: string) => Promise<void>) {
  const name = `proof-${crypto.randomUUID()}`;
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const { sid } = await rooms.createRoom({ name, maxParticipants: 2, emptyTimeout: 60 });
    try {
      const pages = await Promise.all(["a", "b"].map(identity => connect(browser, name, identity)));
      await run(name, pages, sid);
    } finally {
      await rooms.deleteRoom(name);
    }
  } finally {
    await browser.close();
  }
}

export async function expectRetiredRoomClosed() {
  const name = `retired-${crypto.randomUUID()}`;
  const browser = await chromium.launch();
  try {
    await rooms.createRoom({ name });
    await rooms.deleteRoom(name);
    await assert.rejects(connect(browser, name, "a"));
    assert.equal((await rooms.listRooms([name])).length, 0);
  } finally {
    await browser.close();
  }
}

export async function expectPartnerMedia(page: Page, video: boolean) {
  await expect.poll(() => page.evaluate(async (video) => {
    const room = window.room;
    const isA = room.localParticipant.identity === "a";
    const partner = room.remoteParticipants.get(isA ? "b" : "a");
    const microphone = partner?.getTrackPublication(window.LivekitClient.Track.Source.Microphone)?.track;
    if (!microphone) return false;
    const context = new AudioContext();
    const stream = new MediaStream([microphone.mediaStreamTrack]);
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    await new Promise(resolve => window.setTimeout(resolve, 150));
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const peak = Math.max(...spectrum);
    const hz = spectrum.indexOf(peak) * context.sampleRate / analyser.fftSize;
    await context.close();
    if (peak < -50 || Math.abs(hz - (isA ? 880 : 440)) > 30) return false;
    if (!video) return true;

    const camera = partner?.getTrackPublication(window.LivekitClient.Track.Source.Camera)?.videoTrack;
    if (!camera) return false;
    const player = document.createElement("video");
    camera.attach(player);
    await player.play();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(player, 0, 0, 1, 1);
    const pixel = ctx.getImageData(0, 0, 1, 1).data;
    camera.detach(player);
    return pixel[isA ? 2 : 0]! > 200 && pixel[isA ? 0 : 2]! < 50;
  }, video), { timeout: 7_000 }).toBe(true);
}

export async function warmUp(page: Page, video: boolean) {
  await page.waitForFunction(() => window.room.localParticipant.permissions?.canPublish);
  return page.evaluate(async (video) => {
    const local = window.room.localParticipant;
    const { Source } = window.LivekitClient.Track;
    const context = new AudioContext();
    await context.resume();
    const [silent] = context.createMediaStreamDestination().stream.getAudioTracks();
    if (!silent) throw new Error("No silent track");
    const microphone = await local.publishTrack(silent, { source: Source.Microphone, dtx: false });
    const tracks = [microphone.trackSid];
    if (video) {
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 720;
      const [black] = canvas.captureStream(30).getVideoTracks();
      if (!black) throw new Error("No placeholder camera");
      const draw = () => {
        canvas.getContext("2d")!.fillRect(0, 0, canvas.width, canvas.height);
        if (black.readyState === "live") requestAnimationFrame(draw);
      };
      draw();
      const camera = await local.publishTrack(black, { source: Source.Camera, simulcast: false });
      tracks.push(camera.trackSid);
    }
    return tracks;
  }, video);
}

export async function publish(page: Page, video: boolean) {
  await page.evaluate(async (video) => {
    const local = window.room.localParticipant;
    const isA = local.identity === "a";
    const { Source } = window.LivekitClient.Track;
    const context = new AudioContext();
    await context.resume();
    const destination = context.createMediaStreamDestination();
    const tone = context.createOscillator();
    const volume = context.createGain();
    volume.gain.value = 0.25;
    tone.connect(volume).connect(destination);
    const [audio] = destination.stream.getAudioTracks();
    const microphone = local.getTrackPublication(Source.Microphone)?.track;
    if (!audio || !microphone) throw new Error("No synthetic microphone");
    const silent = microphone.mediaStreamTrack;
    await microphone.replaceTrack(audio);
    silent.stop();
    tone.frequency.value = isA ? 1200 : 1600;
    tone.frequency.setValueAtTime(isA ? 440 : 880, context.currentTime + 0.4);
    tone.start();
    if (!video) return;

    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 720;
    const ctx = canvas.getContext("2d")!;
    // Prime the new source with its opening frame before the sender swaps tracks.
    const opening = isA ? "yellow" : "cyan";
    ctx.fillStyle = opening;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const [track] = canvas.captureStream(30).getVideoTracks();
    const camera = local.getTrackPublication(Source.Camera)?.track;
    if (!track || !camera) throw new Error("No synthetic camera");
    const black = camera.mediaStreamTrack;
    await camera.replaceTrack(track);
    black.stop();
    const start = performance.now();
    const draw = () => {
      const elapsed = performance.now() - start;
      const marker = elapsed < 400;
      ctx.fillStyle = marker ? opening : (isA ? "red" : "blue");
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // Match the moving camera fixtures in the browser journeys, including
      // the opening bar that shows the elapsed source time on each frame.
      ctx.fillStyle = marker ? (isA ? "#b4b400" : "#00b4b4") : isA ? "#b40000" : "#0000b4";
      ctx.fillRect(elapsed / 2 % 640, 0, 100, 720);
      requestAnimationFrame(draw);
    };
    draw();
  }, video);
}
