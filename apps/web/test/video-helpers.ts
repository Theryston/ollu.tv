import { execFileSync } from "node:child_process";
import { downloadRecording, finalVideo } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { expect, type Page } from "@playwright/test";
import { supplyMicrophone } from "./call-helpers";

declare global {
  interface Window {
    syntheticCamera?: MediaStreamTrack;
    frontCamera?: boolean;
    noCamera?: boolean;
    allowCamera?: () => void;
  }
}

export async function supplyVideo(page: Page, first: boolean, pending?: "camera" | "mic") {
  await supplyMicrophone(page, first, pending === "mic");
  await page.addInitScript(({ first, pending }) => {
    navigator.mediaDevices.enumerateDevices = async () => (first ? ["user", "environment"] : ["user"])
      .map(deviceId => ({ kind: "videoinput", deviceId, groupId: deviceId, label: deviceId, toJSON: () => ({}) }));
    // Start each marker on the first camera frame drawn into an outgoing
    // stream. Rendering the local preview or sampling a test pixel must not
    // advance the clock while the recorder is still receiving black frames.
    const starts = new WeakMap<MediaStreamTrack, number>();
    const outputs = new WeakSet<HTMLCanvasElement>();
    const capture = HTMLCanvasElement.prototype.captureStream;
    HTMLCanvasElement.prototype.captureStream = function (rate) {
      outputs.add(this);
      return capture.call(this, rate);
    };
    CanvasRenderingContext2D.prototype.drawImage = new Proxy(CanvasRenderingContext2D.prototype.drawImage, {
      apply(draw, context: CanvasRenderingContext2D, args: [CanvasImageSource, ...number[]]) {
        const result = Reflect.apply(draw, context, args);
        const [source] = args;
        if (outputs.has(context.canvas) && source instanceof HTMLVideoElement && source.srcObject instanceof MediaStream) {
          const [input] = source.srcObject.getVideoTracks();
          if (input && !starts.has(input)) starts.set(input, performance.now());
        }
        return result;
      },
    });
    window.supplyCamera = async constraints => {
      if (window.noCamera) throw new DOMException("No camera", "NotFoundError");
      const facing = typeof constraints === "object" && constraints.facingMode;
      const side = typeof facing === "object" && !Array.isArray(facing) ? facing.exact ?? facing.ideal : facing;
      window.frontCamera = side === "user";
      const rear = side === "environment";
      if (pending === "camera" && !window.allowCamera) await new Promise<void>(resolve => { window.allowCamera = resolve; });
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 720;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(30);
      const camera = window.syntheticCamera = stream.getVideoTracks()[0]!;
      const settings = camera.getSettings.bind(camera);
      camera.getSettings = () => ({ ...settings(), facingMode: rear ? "environment" : "user" });
      const draw = () => {
        if (camera.readyState === "ended") return;
        const start = starts.get(camera);
        const elapsed = start === undefined ? 0 : performance.now() - start;
        context.fillStyle = elapsed < 400 ? (first ? "yellow" : "cyan") : (rear ? "lime" : first ? "red" : "blue");
        context.fillRect(0, 0, canvas.width, canvas.height);
        // Keep motion through the first 400 ms too. A frozen opening frame
        // cannot show where the bar was when recording actually began.
        context.fillStyle = elapsed < 400 ? (first ? "#b4b400" : "#00b4b4")
          : rear ? "#00a000" : first ? "#b40000" : "#0000b4";
        context.fillRect(elapsed / 2 % 640, 0, 100, 720);
        requestAnimationFrame(draw);
      };
      draw();
      return stream;
    };
  }, { first, pending });
}

export async function expectMotion(page: Page, color: "red" | "blue" | "green", self = false) {
  const view = page.locator(self ? "[data-call-stage] button video" : "[data-call-stage] > video");
  await expect(view).toBeVisible({ timeout: 10_000 });
  const positions = new Set<number>();
  await expect.poll(async () => {
    const x = await view.evaluate((video: HTMLVideoElement, color) => {
      if (video.readyState < video.HAVE_CURRENT_DATA || video.paused) return -1;
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(video, 0, 0, 64, 1);
      const line = ctx.getImageData(0, 0, 64, 1).data;
      const channel = color === "red" ? 0 : color === "green" ? 1 : 2;
      for (let i = 0; i < line.length; i += 4) {
        if (line[i + channel]! > 150 && line[i + channel]! < 210 &&
          line[i + (channel + 1) % 3]! < 45 && line[i + (channel + 2) % 3]! < 45) return i / 4;
      }
      return -1;
    }, color);
    if (x >= 0) positions.add(x);
    return positions.size;
  }, { timeout: 7_000 }).toBeGreaterThanOrEqual(2);
}

export async function expectVideoRecording(
  parts: { conversation_id: string; object_key: string; status: string }[], paths: string[], output: string,
) {
  const first = parts[0]!;
  const read = () => finalVideo(first.conversation_id);
  const expected = parts.every(part => part.status === "complete") ? "complete" : "incomplete";
  await expect.poll(async () => (await read()).status, { timeout: 30_000 }).toBe(expected);
  const { object_key: key } = await read();
  expect(key).toBeTruthy();
  if (parts.length === 1) {
    expect(key).toBe(first.object_key);
    return;
  }
  expect(parts.map(part => part.object_key)).not.toContain(key);
  await downloadRecording(key!, output);
  const probe = (path: string, fields: string) => execFileSync("ffprobe", [
    "-v", "error", "-select_streams", "v", "-show_entries", fields, "-of", "csv=p=0", path,
  ]).toString().trim();
  expect(probe(output, "stream=codec_name,width,height")).toBe("h264,1280,720");
  const seconds = (path: string) => Number(probe(path, "format=duration"));
  const duration = paths.reduce((sum, path) => sum + seconds(path), 0);
  expect(Math.abs(seconds(output) - duration)).toBeLessThan(0.2);
  const tones = (path: string) => toneDurations(path, [440, 880]);
  const portions = paths.map(tones);
  for (const [index, heard] of tones(output).entries()) {
    const total = portions.reduce((sum, tone) => sum + tone[index]!, 0);
    expect(total).toBeGreaterThan(0);
    expect(heard).toBeGreaterThanOrEqual(total - 100 * paths.length);
  }
}
