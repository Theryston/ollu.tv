import type { Page } from "@playwright/test";

// Count distinct on-screen positions across animation frames. Counting the
// callbacks alone would credit a stalled camera for the display refresh rate.
export async function measureMotion(page: Page, phase: "expansion" | "tracking" | "confirmation") {
  return page.getByRole("application").evaluate(async (surface, stage) => {
    const until = performance.now() + 12_000;
    const initial = surface.getBoundingClientRect();
    const renderer = surface.getAttribute("aria-label");
    const gl = surface.querySelector("canvas")?.getContext("webgl2");
    const extension = gl?.getExtension("WEBGL_debug_renderer_info");
    const device = extension ? gl?.getParameter(extension.UNMASKED_RENDERER_WEBGL) : "Canvas 2D";
    const times: number[] = [];
    let previous = "";
    while (performance.now() < until) {
      const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
      const node = stage === "expansion" ? surface : surface.querySelector(
        stage === "tracking" ? '[role="img"][aria-label^="You ·"]' : '[role="img"][aria-label="Match found · Luanda"]',
      );
      if (!node) continue;
      const { x, y, height } = node.getBoundingClientRect();
      if (stage === "expansion" && height === initial.height) continue;
      const position = stage === "expansion" ? String(height) : `${x},${y}`;
      if (previous !== position) {
        times.push(now);
        previous = position;
      }
      const elapsed = now - times[0]!;
      if (stage === "tracking" ? elapsed >= 3_000 : elapsed > 400 && now - times.at(-1)! > 200) break;
    }
    if (times.length < 3) throw new Error(`No visible movement during ${stage}`);
    const ms = times.at(-1)! - times[0]!;
    const changes = times.length - 1;
    return {
      stage, renderer, device, dpr: devicePixelRatio, width: innerWidth, height: innerHeight,
      changes, ms, fps: changes * 1_000 / ms, finalRenderer: surface.getAttribute("aria-label"),
    };
  }, phase);
}
