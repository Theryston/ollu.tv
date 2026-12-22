import { expect, test } from "@playwright/test";
import { countrySelector } from "./country-selector";

test("losing WebGL keeps the live Guest, group and camera on the 2D map", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en");
  const globe = page.getByRole("application", { name: "Explore the globe" });
  const origin = page.getByRole("img", { name: "You · Salvador, Brazil" });
  await expect(origin).toBeVisible({ timeout: 15_000 });
  await globe.press("ArrowRight");
  await globe.press("+");
  await expect(globe).toHaveAccessibleDescription(/4°S 43°W.*175%/);

  const connections: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/guest/session")) connections.push(request.url());
  });
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) connections.push(socket.url());
  });
  await globe.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("This browser cannot simulate context loss");
    extension.loseContext();
  });

  const map = page.getByRole("application", { name: "Explore the 2D map" });
  await expect(map).toHaveAttribute("aria-busy", "false");
  await expect(map).toHaveAccessibleDescription(/4°S 43°W.*175%/);
  await expect(origin).toBeVisible();
  await expect(countrySelector(page)).toContainText("Brazil");
  await expect(page.getByRole("radio", { name: "Text" })).toBeChecked();
  await map.press("Home");
  await expect(map).toHaveAccessibleDescription(/4°S 53°W.*150%/);
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(page.locator("figcaption")).toContainText("BR · Voice");
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
  await expect(origin).toBeVisible();
  expect(connections).toEqual([]);
});
