import { expect } from "@playwright/test";
import { chooseCountry, countrySelector, test } from "./country-selector";
import { slowMovement } from "./slow-movement";

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("slow movement lowers globe detail before switching to a live 2D map", async ({
  page, context, browser, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 420 });
  await page.goto("/en");
  const globe = page.getByRole("application");
  const viewerName = "You · Salvador, Brazil";
  const viewer = globe.getByRole("img", { name: viewerName });
  await expect(globe).toHaveAccessibleName("Explore the globe");
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("figure")).not.toBeInViewport();
  await slowMovement(globe, 2_100);
  await page.setViewportSize({ width: 390, height: 844 });
  await globe.scrollIntoViewIfNeeded();
  const connections: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/guest/session")) connections.push(request.url());
  });
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) connections.push(socket.url());
  });
  await expect(viewer).not.toHaveCSS("box-shadow", "none");
  await slowMovement(globe, 2_100, viewerName);
  await expect(viewer).toHaveCSS("box-shadow", "none");
  await slowMovement(globe, 3_000);
  const map = page.getByRole("application", { name: "Explore the 2D map" });
  await expect(map).toHaveAttribute("aria-busy", "false");
  await expect(map.getByRole("img", { name: "You · Salvador, Brazil" })).toBeVisible();
  await expect(countrySelector(page)).toContainText("Brazil");
  await expect(page.getByRole("radio", { name: "Text" })).toBeChecked();

  const peer = await browser.newPage();
  try {
    await peer.context().addCookies([{ name: "ollu.origin", value: "rio-branco", url: baseURL! }]);
    await peer.goto("/pt-br");
    await chooseCountry(peer, "Brasil");
    const marker = map.getByRole("img", { name: "Rio Branco, Brazil · 1 online" });
    await marker.tap();
    await expect(map.getByRole("tooltip")).toHaveText("Rio Branco, Brazil · 1 online");
    await chooseCountry(peer, "Estados Unidos");
    await expect(marker).toHaveCount(0);
    await expect(map.getByRole("tooltip")).toHaveCount(0);
    expect(connections).toEqual([]);
  } finally {
    await peer.close();
  }
});
