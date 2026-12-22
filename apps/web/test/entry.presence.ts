import { expect, test, type Page } from "@playwright/test";

function status(page: Page) {
  return page.getByRole("figure").getByRole("status", { name: /Online now|Online agora/ });
}

test("browsing counts people once across tabs, reloads and languages without joining a queue", async ({
  page, context, browser,
}) => {
  test.setTimeout(90_000);
  const tab = await context.newPage();
  await Promise.all([page.goto("/en"), tab.goto("/en")]);
  for (const visitor of [page, tab]) {
    await expect(status(visitor)).toHaveText("1 online · Only you", { timeout: 15_000 });
  }
  await page.getByRole("figure").getByRole("button", { name: "By location" }).click();
  const origins = page.getByRole("dialog", { name: "Online by location" });
  await expect(origins).toContainText("Origin unknown");
  await expect(origins).toContainText("No country estimates yet.");
  await page.keyboard.press("Escape");

  const visitor = await browser.newPage({
    viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true,
  });
  try {
    await visitor.goto("/pt-br");
    for (const client of [page, tab, visitor]) {
      await expect(status(client)).toHaveText("2 online", { timeout: 10_000 });
    }
    await tab.close();
    await page.reload();
    await expect(status(page)).toHaveText("2 online");
    await expect(status(visitor)).toHaveText("2 online");

    const sockets: string[] = [];
    visitor.on("websocket", (socket) => {
      if (socket.url().includes("/socket.io/")) sockets.push(socket.url());
    });
    for (const country of ["Brasil", "Estados Unidos"]) {
      await visitor.getByRole("radio", { name: country }).click();
      for (const mode of ["Texto", "Voz", "Vídeo"]) {
        await visitor.getByRole("radio", { name: mode }).click();
        const together = country === "Brasil" && mode === "Texto";
        await expect(status(visitor)).toHaveText(together ? "2 online" : "1 online · Só você");
        await expect(status(page)).toHaveText(together ? "2 online" : "1 online · Only you");
      }
    }
    expect(sockets).toHaveLength(0);
    await visitor.getByRole("combobox", { name: "Idioma da interface" }).click();
    await visitor.getByRole("option", { name: "English" }).click();
    await expect(visitor.getByRole("radio", { name: "United States" })).toBeChecked();
    await expect(visitor.getByRole("radio", { name: "Video" })).toBeChecked();
    await expect(status(visitor)).toHaveText("1 online · Only you");
    await visitor.getByRole("button", { name: "Start chatting" }).click();
    const dialog = visitor.getByRole("dialog");
    await dialog.getByRole("checkbox", { name: /18/ }).check();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(dialog).toContainText("You haven’t joined a queue.");
    await visitor.keyboard.press("Escape");
    await visitor.getByRole("radio", { name: "Brazil" }).click();
    await visitor.getByRole("radio", { name: "Text" }).click();
    await expect(status(visitor)).toHaveText("2 online");
  } finally {
    await visitor.close();
  }
});

test("city markers and country totals follow the selected US room and mode", async ({
  browser, baseURL,
}) => {
  test.setTimeout(90_000);
  const pages: Page[] = [];
  const locationRequests: string[] = [];
  async function visit(origin?: string, mode = "video", mobile = false) {
    const page = await browser.newPage(mobile ? {
      viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, colorScheme: "dark",
    } : { colorScheme: "light" });
    pages.push(page);
    if (origin) {
      await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL! }]);
    }
    await page.addInitScript((mode) => {
      localStorage.setItem("ollu.country-room", "US");
      localStorage.setItem("ollu.mode", mode);
      // Observe location requests without granting permission or changing the result.
      for (const method of ["getCurrentPosition", "watchPosition"] as const) {
        const original = Geolocation.prototype[method];
        Object.defineProperty(Geolocation.prototype, method, {
          value(...args: unknown[]) {
            console.debug("geolocation." + method);
            return Reflect.apply(original, this, args);
          },
        });
      }
    }, mode);
    page.on("console", (message) => {
      if (message.text().startsWith("geolocation.")) locationRequests.push(message.text());
    });
    const suggestions: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/country-room/suggestion")) suggestions.push(request.url());
    });
    await page.goto(mobile ? "/pt-br" : "/en");
    await expect(status(page)).toHaveText(/^\d+ online/, { timeout: 15_000 });
    expect(suggestions).toEqual([]);
    return page;
  }

  try {
    const first = await visit("salvador");
    await expect(status(first)).toHaveText("1 online · Only you");
    await expect(first.getByRole("radio", { name: "United States" })).toBeChecked();
    await expect(first.getByRole("radio", { name: "Video" })).toBeChecked();
    const globe = first.getByRole("application");
    const origin = globe.getByRole("img", { name: "You · Salvador, Brazil" });
    await expect(origin).toBeVisible({ timeout: 15_000 });
    await expect(globe.getByText("You · Salvador", { exact: true })).toBeVisible();
    const arc = globe.getByRole("img", { name: /Illustrative arc/ });
    const emptyTarget = globe.getByText("US · 0", { exact: true });
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    await expect(emptyTarget).toBeVisible();
    await expect(globe.getByRole("img", { name: /Brazil · .* online/ })).toHaveCount(0);
    await globe.getByRole("img", { name: "United States · 0 online" }).hover();
    await expect(globe.getByRole("tooltip")).toHaveText("United States · 0 online");
    await origin.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("You");
    const details = first.getByRole("button", { name: "By location" });
    await expect(details).toBeVisible();
    await expect(first.getByRole("figure")).toContainText("Test location");
    await details.press("Enter");
    const dialog = first.getByRole("dialog", { name: "Online by location" });
    const list = dialog.getByRole("list", { name: "Countries" });
    const cities = dialog.getByRole("list", { name: "Cities" }).getByRole("listitem");
    await expect(dialog).toContainText("Salvador, Brazil");
    await expect(dialog).toContainText("Test city");
    await expect(dialog).toContainText("IP address");
    await expect(dialog).toContainText("illustrative");
    await expect(list.getByRole("listitem")).toHaveText(["Brazil 1"]);
    await expect(cities).toHaveText(["Salvador, Brazil 1"]);
    const second = await visit("BR", "video", true);
    await expect(list.getByRole("listitem")).toHaveText(["Brazil 2"]);
    await expect(cities).toHaveText(["Salvador, Brazil 1"]);
    await first.keyboard.press("Escape");
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    const destination = globe.getByRole("img", { name: "Brazil · 2 online", exact: true });
    await destination.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("Brazil · 2 online");
    const initial = await destination.boundingBox();
    await details.press("Enter");
    const mobileGlobe = second.getByRole("application");
    await expect(mobileGlobe.getByText("Você · BR", { exact: true })).toBeVisible();
    await expect(mobileGlobe.getByText("US · 0", { exact: true })).toBeVisible();
    await mobileGlobe.getByRole("img", { name: "Estados Unidos · 0 online" }).tap();
    await expect(mobileGlobe.getByRole("tooltip")).toHaveText("Estados Unidos · 0 online");
    await mobileGlobe.getByRole("img", { name: "Salvador, Brasil · 1 online" }).tap();
    await expect(mobileGlobe.getByRole("tooltip")).toHaveText("Salvador, Brasil · 1 online");
    await mobileGlobe.getByRole("img", { name: "Você · Brasil" }).tap();
    await expect(mobileGlobe.getByRole("tooltip")).toHaveText("Você");
    await expect(mobileGlobe.getByRole("img", { name: "Arco ilustrativo · Estados Unidos" })).toBeVisible();
    await second.getByRole("button", { name: "Por local" }).tap();
    const mobile = second.getByRole("dialog", { name: "Online por local" });
    const mobileCountries = mobile.getByRole("list", { name: "Países" }).getByRole("listitem");
    const mobileCities = mobile.getByRole("list", { name: "Cidades" }).getByRole("listitem");
    await expect(mobile).toContainText("Estimativa do país");
    await expect(mobileCities).toHaveText(["Salvador, Brasil 1"]);
    await expect(mobile).toContainText("endereço IP");
    expect(await mobile.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

    const abroad = await visit("PT");
    await expect(status(abroad)).toHaveText("3 online");
    await expect(list.getByRole("listitem")).toHaveText(["Brazil 2", "Portugal 1"]);
    const voice = await visit("new-york", "voice");
    await expect(status(voice)).toHaveText("1 online · Only you");
    const local = await visit();
    await expect(status(local)).toHaveText("4 online");
    const unknown = local.getByRole("application");
    await expect(unknown.getByRole("img", { name: "Portugal · 1 online" })).toBeVisible();
    await expect(unknown.getByRole("img", { name: "Salvador, Brazil · 1 online" })).toBeVisible();
    await expect(unknown.getByRole("img", { name: /You|Illustrative arc/ })).toHaveCount(0);
    await local.getByRole("button", { name: "By location" }).click();
    await expect(local.getByRole("dialog")).toContainText("Origin unknown");
    await expect(dialog).toContainText("4 online");
    await expect(list.getByRole("listitem")).toHaveText(["Brazil 2", "Portugal 1"]);
    await expect(mobileCountries).toHaveText(["Brasil 2", "Portugal 1"]);
    await expect(mobileCities).toHaveText(["Salvador, Brasil 1"]);
    await first.keyboard.press("Escape");
    await expect(details).toBeFocused();
    expect(await destination.boundingBox()).toEqual(initial);
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    await globe.getByRole("img", { name: "Portugal · 1 online" }).hover();
    await expect(globe.getByRole("tooltip")).toHaveText("Portugal · 1 online");
    await expect(first.getByRole("radio", { name: "United States" })).toBeChecked();
    await expect(first.getByRole("radio", { name: "Video" })).toBeChecked();

    await first.getByRole("radio", { name: "Voice" }).click();
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    const newYork = globe.getByText("New York · 1", { exact: true });
    await expect(newYork).toBeVisible();
    await expect(destination).toHaveCount(0);
    await expect(globe.getByRole("tooltip")).toHaveCount(0);
    await first.getByRole("radio", { name: "Video" }).click();
    await expect(destination).toBeVisible();
    await expect(emptyTarget).toBeVisible();
    await voice.getByRole("radio", { name: "Video" }).click();
    await expect(status(voice)).toHaveText("5 online");
    await expect(mobileCountries).toHaveText(["Brasil 2", "Estados Unidos 1", "Portugal 1"]);
    await expect(mobileCities).toHaveText(["Salvador, Brasil 1", "New York, Estados Unidos 1"]);
    await expect(newYork).toBeVisible();
    await globe.getByRole("img", { name: "New York, United States · 1 online" }).hover();
    await expect(globe.getByRole("tooltip")).toHaveText("New York, United States · 1 online");
    await voice.getByRole("radio", { name: "Voice" }).click();
    await expect(status(first)).toHaveText("4 online");
    await expect(emptyTarget).toBeVisible();
    await expect(mobileCities).toHaveText(["Salvador, Brasil 1"]);
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    await voice.getByRole("radio", { name: "Video" }).click();
    await expect(status(first)).toHaveText("5 online");
    expect(locationRequests).toEqual([]);
  } finally {
    await Promise.all(pages.map((page) => page.close()));
  }
});

test("tabs follow explicit choices despite a late suggestion and a stale reload", async ({
  page, context, browser,
}) => {
  test.setTimeout(90_000);
  const release = Promise.withResolvers<void>();
  const suggestion = "**/country-room/suggestion";
  await page.route(suggestion, async (route) => {
    const response = await route.fetch({
      headers: { ...route.request().headers(), "cf-ipcountry": "US" },
    });
    await release.promise;
    await route.fulfill({ response });
  });
  await page.addInitScript(() => localStorage.setItem("ollu.mode", "voice"));
  const request = page.waitForRequest(suggestion);
  await page.goto("/en");
  await request;
  await page.getByRole("radio", { name: "Brazil" }).click();
  release.resolve();
  await expect(status(page)).toHaveText("1 online · Only you");
  const tab = await context.newPage();
  await tab.goto("/en");
  await expect(status(tab)).toHaveText("1 online · Only you");

  function saveBrazilVoice() {
    localStorage.setItem("ollu.country-room", "BR");
    localStorage.setItem("ollu.mode", "voice");
  }
  const from = await browser.newPage();
  const to = await browser.newPage();
  try {
    await from.addInitScript(saveBrazilVoice);
    await to.addInitScript(() => localStorage.setItem("ollu.country-room", "US"));
    await Promise.all([from.goto("/en"), to.goto("/en")]);
    for (const visitor of [page, tab, from]) await expect(status(visitor)).toHaveText("2 online");
    await expect(status(to)).toHaveText("1 online · Only you");
    for (const name of ["Video", "Text", "United States"]) {
      await page.getByRole("radio", { name }).click();
    }

    async function expectUnitedStatesText() {
      for (const visitor of [page, tab, to]) {
        await expect(visitor.getByRole("radio", { name: "United States" })).toBeChecked();
        await expect(visitor.getByRole("radio", { name: "Text" })).toBeChecked();
        await expect(status(visitor)).toHaveText("2 online");
      }
      await expect(status(from)).toHaveText("1 online · Only you");
    }
    await expectUnitedStatesText();
    await tab.addInitScript(saveBrazilVoice);
    await tab.reload();
    await expectUnitedStatesText();
    expect(await tab.evaluate(() => [
      localStorage.getItem("ollu.country-room"), localStorage.getItem("ollu.mode"),
    ])).toEqual(["US", "text"]);

    await context.setOffline(true);
    await expect(status(page)).toContainText("Reconnecting");
    await page.getByRole("radio", { name: "Brazil" }).click();
    await page.getByRole("radio", { name: "Voice" }).click();
    await tab.evaluate(() => {
      localStorage.setItem("ollu.country-room", "US");
      localStorage.setItem("ollu.mode", "text");
    });
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("dialog")).toContainText("Brazil · Voice");
    await page.keyboard.press("Escape");
    await context.setOffline(false);
    for (const visitor of [page, tab, from]) {
      await expect(visitor.getByRole("radio", { name: "Brazil" })).toBeChecked();
      await expect(visitor.getByRole("radio", { name: "Voice" })).toBeChecked();
      await expect(status(visitor)).toHaveText("2 online", { timeout: 10_000 });
    }
    await expect(status(to)).toHaveText("1 online · Only you");
  } finally {
    await Promise.all([from.close(), to.close()]);
  }
});

test("Guests in the same city share one destination and different cities get separate counts", async ({
  page, browser, baseURL,
}) => {
  const neighbor = await browser.newPage();
  const visitor = await browser.newPage();
  async function visit(client: Page, city: string) {
    await client.context().addCookies([{ name: "ollu.origin", value: city, url: baseURL! }]);
    await client.goto("/en");
    await expect(status(client)).toHaveText(/^\d+ online/, { timeout: 15_000 });
  }

  try {
    await Promise.all([visit(page, "salvador"), visit(neighbor, "salvador")]);
    const globe = page.getByRole("application");
    const shared = globe.getByRole("img", { name: "Salvador, Brazil · 2 online" });
    await expect(shared).toBeVisible({ timeout: 15_000 });
    await shared.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("Salvador, Brazil · 2 online");
    await globe.getByRole("img", { name: "You · Salvador, Brazil" }).hover();
    await expect(globe.getByRole("tooltip")).toHaveText("You");

    await visit(visitor, "sao-paulo");
    const other = globe.getByRole("img", { name: "São Paulo, Brazil · 1 online" });
    await expect(other).toBeVisible();
    await expect(shared).toBeVisible();
    await expect(globe.getByRole("img", { name: "Brazil · 3 online", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "By location" }).click();
    const dialog = page.getByRole("dialog");
    const countries = dialog.getByRole("list", { name: "Countries" }).getByRole("listitem");
    const cities = dialog.getByRole("list", { name: "Cities" }).getByRole("listitem");
    await expect(countries).toHaveText(["Brazil 3"]);
    await expect(cities).toHaveText(["Salvador, Brazil 2", "São Paulo, Brazil 1"]);

    await neighbor.getByRole("radio", { name: "Voice" }).click();
    await expect(countries).toHaveText(["Brazil 2"]);
    await expect(cities).toHaveText(["Salvador, Brazil 1", "São Paulo, Brazil 1"]);
    await page.keyboard.press("Escape");
    await expect(globe.getByRole("img", { name: /Salvador, Brazil · \d+ online/ })).toHaveCount(0);
    await expect(other).toBeVisible();
    await expect(globe.getByText("São Paulo · 1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([neighbor.close(), visitor.close()]);
  }
});
