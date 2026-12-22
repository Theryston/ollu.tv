import type { Locator } from "@playwright/test";

// Compete for the browser's main thread during real camera changes. Leave
// performance.now, the frame scheduler and both graphics APIs untouched.
export async function slowMovement(globe: Locator, duration: number) {
  await globe.evaluate(async (element, ms) => {
    const end = performance.now() + ms;
    let east = true;
    while (performance.now() < end && element.isConnected) {
      await new Promise(requestAnimationFrame);
      element.dispatchEvent(new KeyboardEvent("keydown", {
        key: east ? "ArrowRight" : "ArrowLeft", bubbles: true,
      }));
      east = !east;
      const busyUntil = performance.now() + 60;
      while (performance.now() < busyUntil) { /* Simulate another task on the page. */ }
    }
  }, duration);
}
