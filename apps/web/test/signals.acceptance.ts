import { expect, test } from "@playwright/test";
import { enter } from "./match-helpers";

for (const collection of ["available", "blocked", "failed"] as const) {
  test(`Search proceeds with fingerprint collection ${collection}`, async ({ page, baseURL }) => {
    // FingerprintJS starts collection with a bounded idle callback. Simulate
    // browsers that never schedule it or deny access to that API.
    if (collection !== "available") await page.addInitScript((scenario) => {
      const schedule = window.requestIdleCallback.bind(window);
      window.requestIdleCallback = (callback, options) => {
        if (options?.timeout !== 100) return schedule(callback, options);
        if (scenario === "failed") throw new DOMException("Denied", "SecurityError");
        return 0;
      };
    }, collection);
    let observation: "available" | "unavailable" | undefined;
    await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        if (typeof message === "string" && message.includes('"action":"start"')) {
          if (/"fingerprint":"[0-9a-f]{32}"/.test(message)) observation = "available";
          if (message.includes('"fingerprint":null')) observation = "unavailable";
        }
        server.send(message);
      });
    });
    await enter(page, baseURL!, "en", "BR", "DE", "text");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect.poll(() => observation).toBe(collection === "available" ? "available" : "unavailable");
  });
}
