import { expect, type Page } from "@playwright/test";
import { supplyMicrophone } from "./call-helpers";

declare global {
  interface Window {
    syntheticCamera?: MediaStreamTrack;
    frontCamera?: boolean;
    allowCamera?: () => void;
  }
}

export async function supplyVideo(page: Page, first: boolean, pending?: "camera" | "mic") {
  await supplyMicrophone(page, first, pending === "mic");
  await page.addInitScript(({ first, pending }) => {
    window.supplyCamera = async constraints => {
      const facing = typeof constraints === "object" && constraints.facingMode;
      window.frontCamera = facing === "user" || (!!facing && typeof facing === "object" && "ideal" in facing && facing.ideal === "user");
      if (pending === "camera") await new Promise<void>(resolve => { window.allowCamera = resolve; });
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 720;
      const context = canvas.getContext("2d")!;
      const stream = canvas.captureStream(30);
      const camera = window.syntheticCamera = stream.getVideoTracks()[0]!;
      let start: number | undefined;
      const replace = RTCRtpSender.prototype.replaceTrack;
      RTCRtpSender.prototype.replaceTrack = async function (track) {
        await replace.call(this, track);
        if (track === camera) start = performance.now();
      };
      const draw = () => {
        if (camera.readyState === "ended") return;
        const elapsed = start ? performance.now() - start : 0;
        context.fillStyle = elapsed < 400 ? (first ? "yellow" : "cyan") : (first ? "red" : "blue");
        context.fillRect(0, 0, canvas.width, canvas.height);
        if (elapsed >= 400) {
          context.fillStyle = first ? "#b40000" : "#0000b4";
          context.fillRect(elapsed / 2 % 640, 0, 100, 720);
        }
        requestAnimationFrame(draw);
      };
      draw();
      return stream;
    };
  }, { first, pending });
}

export async function expectMotion(page: Page, color: "red" | "blue", self = false) {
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
      const channel = color === "red" ? 0 : 2;
      for (let i = 0; i < line.length; i += 4) {
        if (line[i + channel]! > 150 && line[i + channel]! < 210 &&
          line[i + 1]! < 45 && line[i + 2 - channel]! < 45) return i / 4;
      }
      return -1;
    }, color);
    if (x >= 0) positions.add(x);
    return positions.size;
  }, { timeout: 7_000 }).toBeGreaterThanOrEqual(2);
}
