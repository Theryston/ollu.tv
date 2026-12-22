import { expect, type Locator } from "@playwright/test";

// Compete for the browser's main thread during real camera changes. Leave
// performance.now, the frame scheduler and both graphics APIs untouched.
export async function slowMovement(surface: Locator, duration: number, markerName?: string) {
  const reduced = await surface.evaluate(async (element, { duration, markerName }) => {
    const end = performance.now() + duration;
    let east = true;
    let reduced = false;
    while (performance.now() < end && element.isConnected) {
      await new Promise(requestAnimationFrame);
      // Observe the intermediate detail on a visible WebGL frame. The same
      // application can already be a 2D map when the workload finishes.
      if (markerName && !reduced && element.getAttribute("aria-label") === "Explore the globe") {
        const marker = element.querySelector(`[role="img"][aria-label="${CSS.escape(markerName)}"]`);
        reduced = !!marker?.getClientRects().length && getComputedStyle(marker).boxShadow === "none";
      }
      element.dispatchEvent(new KeyboardEvent("keydown", {
        key: east ? "ArrowRight" : "ArrowLeft", bubbles: true,
      }));
      east = !east;
      const busyUntil = performance.now() + 60;
      while (performance.now() < busyUntil) { /* Simulate another task on the page. */ }
    }
    return reduced;
  }, { duration, markerName });
  if (markerName) expect(reduced, `Reduced-detail globe with ${markerName}`).toBe(true);
}
