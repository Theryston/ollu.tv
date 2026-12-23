import { expect, test } from "@playwright/test";
import { chooseCountry, countrySelector } from "./country-selector";

test("two Guests on localhost see each other in Brazil Video with a 127.0.0.1 API", async ({
  page, browser, baseURL,
}) => {
  const home = new URL("/pt-br", baseURL);
  home.hostname = "localhost";
  const peer = await browser.newPage();
  try {
    for (const [visitor, origin] of [[page, "rio"], [peer, "recife"]] as const) {
      await visitor.context().addCookies([{ name: "ollu.origin", value: origin, url: home.origin }]);
      await visitor.goto(home.href);
      await chooseCountry(visitor, "Brasil");
      await visitor.getByRole("radio", { name: "Vídeo" }).click();
    }
    // Other tests may be in this room. Check the other Guest's city on each globe.
    for (const [visitor, city] of [[page, "Recife"], [peer, "Rio de Janeiro"]] as const) {
      const status = visitor.getByRole("status", { name: "Online agora" });
      await expect(status).toHaveText(/^\d+ online$/, { timeout: 10_000 });
      const globe = visitor.getByRole("application");
      await globe.scrollIntoViewIfNeeded();
      await expect(globe.getByRole("img", { name: `${city}, Brasil ·` })).toBeVisible({ timeout: 15_000 });
    }
  } finally {
    await peer.close();
  }
});

test("a rejected Guest session leaves the form usable without promising a reconnect", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.guest", value: "invalid", url: baseURL! }]);
  await page.goto("/en");
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText("Live count unavailable");
  await expect(countrySelector(page)).toBeDisabled();
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(page.getByRole("radio", { name: "Voice" })).toBeChecked();
  await page.getByRole("button", { name: "Start chatting" }).click();
  const dialog = page.getByRole("dialog", { name: "Before you join" });
  await expect(dialog).toContainText("We couldn’t check your access");
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
});

test("a Guest can retry age confirmation and skip it across tabs, visits, languages and Modes", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "BR", url: baseURL! }]);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/pt-br");
  await expect(page.getByRole("status", { name: "Online agora" })).toContainText("online");
  const tab = await context.newPage();
  await tab.goto("/en");
  await expect(tab.getByRole("status", { name: "Online now" })).toContainText("online");
  await page.getByRole("radio", { name: "Voz" }).click();
  const start = page.getByRole("button", { name: "Começar a conversar" });
  await start.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Brasil · Voz");
  await dialog.getByRole("checkbox", { name: /18/ }).check();
  const submit = dialog.getByRole("button", { name: "Continuar" });
  await context.setOffline(true);
  await submit.click();
  await expect(dialog.getByRole("alert")).toContainText("Não foi possível salvar");
  await context.setOffline(false);
  await submit.click();
  await expect(page.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(start).toBeVisible();

  await tab.getByRole("radio", { name: "Video" }).click();
  await tab.getByRole("button", { name: "Start chatting" }).click();
  await expect(tab.getByRole("heading", { name: "Searching" })).toBeVisible();
  await expect(tab.getByText("Brazil · Video", { exact: true })).toBeVisible();
  await tab.getByRole("button", { name: "Cancel" }).click();
  await expect(tab.getByRole("button", { name: "Start chatting" })).toBeVisible();
  await tab.close();
  await page.reload();
  await start.click();
  await expect(page.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Segurança" }).click();
  await expect(dialog).toContainText("gravações das chamadas de voz e vídeo");

  await context.clearCookies({ name: "ollu.guest" });
  await page.reload();
  await start.click();
  await expect(page.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(start).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("ollu.browser-key"));
  await context.clearCookies({ name: "ollu.guest" });
  await page.reload();
  await start.click();
  await expect(dialog.getByRole("checkbox", { name: /18/ })).not.toBeChecked();
  await expect(submit).toBeDisabled();
});

test("a forbidden reconnect clears the last count and the Guest's city marker", async ({ context, page, baseURL }) => {
  await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.goto("/en");
  const status = page.getByRole("status", { name: "Online now" });
  const marker = page.getByRole("img", { name: "You · Salvador, Brazil" });
  await expect(marker).toBeVisible({ timeout: 15_000 });
  await expect(countrySelector(page)).toBeEnabled();
  await context.setOffline(true);
  await expect(status).toContainText("Reconnecting");
  await expect(marker).toBeVisible();
  await context.addCookies([{ name: "ollu.guest", value: "invalid", url: baseURL! }]);
  await context.setOffline(false);
  await expect(status).toHaveText("Live count unavailable", { timeout: 10_000 });
  await expect(countrySelector(page)).toBeDisabled();
  await expect(page.getByRole("application").getByRole("img")).toHaveCount(0);
  await expect(marker).toHaveCount(0);
  await page.getByRole("radio", { name: "Video" }).click();
  await expect(page.getByRole("radio", { name: "Video" })).toBeChecked();
});

test("a selection recovers from malformed or missing acknowledgements and a malformed view", async ({ page }) => {
  test.setTimeout(45_000);
  const faults = ["bad ack", "lost ack", "bad view"];
  let active = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
    const server = route.connectToServer();
    const fault = faults[0];
    server.onMessage((frame) => {
      // Forward the live protocol, damaging just one server reply per connection.
      if (typeof frame === "string" && active && fault && fault === faults[0]) {
        if (fault === "bad view" && frame.startsWith('42["presence:view",')) {
          faults.shift();
          return route.send('42["presence:view",{"online":0}]');
        }
        if (fault !== "bad view" && /^43\d+\[/.test(frame)) {
          faults.shift();
          if (fault === "bad ack") route.send(frame.replace(/\[.*$/, "[null]"));
          return;
        }
      }
      route.send(frame);
    });
  });
  const status = page.getByRole("status", { name: "Online now" });
  await page.goto("/en");
  await expect(status).toHaveText(/^\d+ online/, { timeout: 10_000 });
  active = true;
  await page.getByRole("radio", { name: "Voice" }).click();
  await expect(status).toHaveText(/^\d+ online/, { timeout: 20_000 });
  expect(faults).toEqual([]);
  await expect(page.locator("figcaption")).toContainText("BR · Voice");
});

test("clearing both recognition and the Guest cookie without reloading checks in and queues the same new identity", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "IE", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "NZ"));
  await page.goto("/en");
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
  await page.getByRole("radio", { name: "Video" }).click();
  for (const previous of ["unconfirmed", "confirmed"]) {
    await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
    await expect(page.locator("figcaption")).toContainText("NZ · Video");
    await page.evaluate(() => localStorage.removeItem("ollu.browser-key"));
    await context.clearCookies({ name: "ollu.guest" });
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("dialog")).toContainText("New Zealand · Video");
    await page.getByRole("checkbox", { name: /18/ }).check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Searching" }), previous).toBeVisible();
    const tab = await context.newPage();
    await tab.goto("/en");
    await expect(tab.getByRole("button", { name: "Take control" })).toBeVisible();
    await expect(tab.getByText("New Zealand · Video", { exact: true })).toBeVisible();
    await tab.close();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
  }
});

test("a Mode choice before the first subscription preserves an empty saved destination", async ({
  context, page, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "IE", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "NZ"));
  const session = "**/guest/session";
  const release = Promise.withResolvers<void>();
  await page.route(session, async (route) => {
    await release.promise;
    await route.continue();
  });
  const pending = page.waitForRequest(session);
  await page.goto("/en");
  await pending;
  await page.getByRole("radio", { name: "Video" }).click();
  release.resolve();
  await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
  await expect(page.locator("figcaption")).toContainText("NZ · Video");
  await expect(countrySelector(page)).toContainText("0 online");
  await page.getByRole("button", { name: "Start chatting" }).click();
  await expect(page.getByRole("dialog")).toContainText("New Zealand · Video");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await expect(page.getByText("New Zealand · Video", { exact: true })).toBeVisible();
});
