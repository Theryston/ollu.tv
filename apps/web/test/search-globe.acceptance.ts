import { expect, test } from "@playwright/test";
import { countrySelector } from "./country-selector";

test("a search in an empty country fills the screen and keeps the live globe", async ({
  page, context, baseURL, isMobile,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "manaus", url: baseURL! }]);
  await page.addInitScript(() => {
    localStorage.setItem("ollu.country-room", "PE");
    localStorage.setItem("ollu.mode", "voice");
  });
  await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
  await page.goto(isMobile ? "/pt-br" : "/en");
  const figure = page.getByRole("figure");
  const viewer = figure.getByRole("img", { name: /^(You|Você) · Manaus, / });
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  await expect(countrySelector(page)).toContainText("0 online");
  const connections: string[] = [];
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) connections.push(socket.url());
  });
  const start = page.getByRole("button", { name: /Start chatting|Começar a conversar/ });
  await start.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /Continue|Continuar/ }).click();

  await expect.poll(() => figure.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(figure.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();
  await expect(figure.getByRole("timer")).toBeInViewport();
  const cancel = figure.getByRole("button", { name: /Cancel/ });
  await expect(cancel).toBeInViewport();
  await expect(cancel).toBeFocused();
  await expect(figure.getByRole("status", { name: /Online/ })).toContainText("1 online");
  await expect(figure.getByText("PE · 0")).toBeVisible();
  await expect(viewer).toBeVisible();
  await expect(figure.getByRole("img", { name: /Illustrative arc|Arco ilustrativo/ })).toHaveCount(0);
  await expect(countrySelector(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await expect(countrySelector(page)).toContainText("Peru");
  await expect(page.getByRole("radio", { name: /Voice|Voz/ })).toBeChecked();
  expect(connections).toEqual([]);
});

test("a returning Guest can cancel as the globe expands", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "ollu.origin", value: "rio", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "UY"));
  await page.goto("/en");
  const globe = page.getByRole("application");
  await expect(globe.getByRole("img", { name: /^You · Rio/ })).toBeVisible({ timeout: 15_000 });
  const confirmation = await page.request.post("http://127.0.0.1:3411/guest/confirm-age", {
    data: { ageConfirmed: true },
  });
  expect(confirmation.ok()).toBeTruthy();
  const start = page.getByRole("button", { name: "Start chatting" });
  await start.scrollIntoViewIfNeeded();
  // Observe the visible surface on the way to full screen. The same live
  // map must have an intermediate size before reaching the final one.
  const expanding = globe.evaluate((surface) => new Promise<boolean>((resolve) => {
    const heights = new Set<number>();
    const end = performance.now() + 4_000;
    function sample() {
      heights.add(Math.round(surface.getBoundingClientRect().height));
      if (!surface.isConnected || performance.now() > end) return resolve(false);
      if (heights.size >= 3) return resolve(true);
      requestAnimationFrame(sample);
    }
    sample();
  }));
  await start.click();
  expect(await expanding).toBe(true);
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await cancel.press("Enter");
  await expect(start).toBeFocused();
  await expect(countrySelector(page)).toContainText("Uruguay");
});
