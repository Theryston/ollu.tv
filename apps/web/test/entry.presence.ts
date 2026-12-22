import { expect, type Page } from "@playwright/test";
import { chooseCountry, countrySelector, test } from "./country-selector";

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
  const globe = page.getByRole("application");
  await expect(globe).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(globe.getByRole("img")).toHaveCount(0);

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
      await chooseCountry(visitor, country);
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
    await expect(countrySelector(visitor)).toContainText("United States");
    await expect(visitor.getByRole("radio", { name: "Video" })).toBeChecked();
    await expect(status(visitor)).toHaveText("1 online · Only you");
    await visitor.getByRole("button", { name: "Start chatting" }).click();
    const dialog = visitor.getByRole("dialog");
    await dialog.getByRole("checkbox", { name: /18/ }).check();
    await dialog.getByRole("button", { name: "Continue" }).click();
    await expect(visitor.locator("#entry").getByRole("alert")).toContainText("estimate your country");
    await chooseCountry(visitor, "Brazil");
    await visitor.getByRole("radio", { name: "Text" }).click();
    await expect(status(visitor)).toHaveText("2 online");
  } finally {
    await visitor.close();
  }
});

test("city markers and totals follow reciprocal targets and the selected mode", async ({
  browser, baseURL,
}) => {
  test.setTimeout(90_000);
  const pages: Page[] = [];
  const locationRequests: string[] = [];
  async function visit(origin?: string, mode = "video", mobile = false, target = "US") {
    const page = await browser.newPage(mobile ? {
      viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, colorScheme: "dark",
    } : { colorScheme: "light" });
    pages.push(page);
    if (origin) {
      await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL! }]);
    }
    await page.addInitScript(({ target, mode }) => {
      localStorage.setItem("ollu.country-room", target);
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
    }, { target, mode });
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
    await expect(countrySelector(first)).toContainText("United States");
    await expect(first.getByRole("radio", { name: "Video" })).toBeChecked();
    const globe = first.getByRole("application");
    const origin = globe.getByRole("img", { name: "You · Salvador, Brazil" });
    await expect(origin).toBeVisible({ timeout: 15_000 });
    await expect(globe.getByText("You · Salvador", { exact: true })).toBeVisible();
    const arc = globe.getByRole("img", { name: /Illustrative arc/ });
    const emptyTarget = globe.getByText("US · 0", { exact: true });
    await expect(emptyTarget).toBeVisible();
    await expect(globe.getByRole("img")).toHaveCount(1);
    await expect(arc).toHaveCount(0);
    await origin.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("You");
    const caption = first.locator("figcaption");
    await expect(caption.getByRole("button")).toHaveCount(0);
    await expect(caption).toHaveText(/^(US · Video\s*1 online · Only you|1 online · Only you\s*US · Video)$/);

    const second = await visit("BR", "video", true);
    await expect(status(first)).toHaveText("1 online · Only you");
    await expect(arc).toHaveCount(0);
    await expect(globe.getByRole("img")).toHaveCount(1);
    const mobileGlobe = second.getByRole("application");
    await expect(mobileGlobe.getByText("Você · BR", { exact: true })).toBeVisible();
    await expect(mobileGlobe.getByText("US · 0", { exact: true })).toBeVisible();
    await expect(mobileGlobe.getByRole("img", { name: "Estados Unidos · 0 online" })).toHaveCount(0);
    await expect(mobileGlobe.getByRole("img", { name: "Salvador, Brasil · 1 online" })).toHaveCount(0);
    await mobileGlobe.getByRole("img", { name: "Você · Brasil" }).tap();
    await expect(mobileGlobe.getByRole("tooltip")).toHaveText("Você");
    const mobileArc = mobileGlobe.getByRole("img", { name: /Arco ilustrativo/ });
    await expect(mobileArc).toHaveCount(0);
    const mobileCaption = second.locator("figcaption");
    await expect(mobileCaption.getByRole("button")).toHaveCount(0);
    await expect(mobileCaption).toHaveText(/^(US · Vídeo\s*1 online · Só você|1 online · Só você\s*US · Vídeo)$/);
    expect(await mobileCaption.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);

    const voice = await visit("US", "voice", false, "BR");
    await expect(status(voice)).toHaveText("1 online · Only you");
    const local = await visit();
    await expect(status(local)).toHaveText("3 online");
    const unknown = local.getByRole("application");
    const brazil = unknown.getByRole("img", { name: "Brazil · 2 online", exact: true });
    await brazil.hover();
    await expect(unknown.getByRole("tooltip")).toHaveText("Brazil · 2 online");
    const initial = await brazil.boundingBox();
    const abroad = await visit("PT");
    await expect(status(abroad)).toHaveText("1 online · Only you");
    await expect(abroad.getByRole("application").getByRole("img", { name: /Illustrative arc/ })).toHaveCount(0);
    await expect(status(local)).toHaveText("4 online");
    await expect(globe.getByRole("img", { name: "Portugal · 1 online" })).toHaveCount(0);
    await expect(unknown.getByRole("img", { name: "Salvador, Brazil · 1 online" })).toBeVisible();
    await expect(unknown.getByRole("img", { name: /You|Illustrative arc/ })).toHaveCount(0);
    await expect(status(first)).toHaveText("1 online · Only you");
    await expect(status(second)).toHaveText("1 online · Só você");
    const mobileNewYork = mobileGlobe.getByRole("img", { name: "New York, Estados Unidos · 1 online" });
    await expect(mobileNewYork).toHaveCount(0);
    expect(await brazil.boundingBox()).toEqual(initial);
    await expect(arc).toHaveCount(0);
    await unknown.getByRole("img", { name: "Portugal · 1 online" }).hover();
    await expect(unknown.getByRole("tooltip")).toHaveText("Portugal · 1 online");
    await expect(countrySelector(first)).toContainText("United States");
    await expect(first.getByRole("radio", { name: "Video" })).toBeChecked();

    await first.getByRole("radio", { name: "Voice" }).click();
    const countryOnly = globe.getByRole("img", { name: "United States · 1 online", exact: true });
    await countryOnly.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("United States · 1 online");
    await expect(arc).toHaveCount(0);
    await voice.context().addCookies([{ name: "ollu.origin", value: "new-york", url: baseURL! }]);
    await voice.reload();
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    await expect(countryOnly).toHaveCount(0);
    const newYork = globe.getByText("New York · 1", { exact: true });
    await expect(newYork).toBeVisible();
    await expect(brazil).toHaveCount(0);
    await expect(globe.getByRole("tooltip")).toHaveCount(0);
    await first.getByRole("radio", { name: "Video" }).click();
    await expect(brazil).toBeVisible();
    await expect(emptyTarget).toBeVisible();
    await expect(arc).toHaveCount(0);
    await voice.getByRole("radio", { name: "Video" }).click();
    await expect(status(voice)).toHaveText("3 online");
    await expect(status(first)).toHaveText("2 online");
    await expect(status(second)).toHaveText("2 online");
    await expect(mobileNewYork).toBeVisible();
    await expect(mobileArc).toHaveAccessibleName("Arco ilustrativo · Estados Unidos");
    await mobileNewYork.tap();
    await expect(mobileGlobe.getByRole("tooltip")).toHaveText("New York, Estados Unidos · 1 online");
    await expect(mobileGlobe.getByRole("img", { name: "Salvador, Brasil · 1 online" })).toHaveCount(0);
    await expect(voice.getByRole("application").getByRole("img", { name: "Salvador, Brazil · 1 online" })).toBeVisible();
    await expect(newYork).toBeVisible();
    await globe.getByRole("img", { name: "New York, United States · 1 online" }).hover();
    await expect(globe.getByRole("tooltip")).toHaveText("New York, United States · 1 online");
    await voice.getByRole("radio", { name: "Voice" }).click();
    await expect(status(first)).toHaveText("1 online · Only you");
    await expect(emptyTarget).toBeVisible();
    await expect(mobileNewYork).toHaveCount(0);
    await expect(arc).toHaveCount(0);
    await expect(mobileArc).toHaveCount(0);
    await voice.getByRole("radio", { name: "Video" }).click();
    await expect(status(first)).toHaveText("2 online");
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");

    await chooseCountry(voice, "United States");
    await expect(status(voice)).toHaveText("1 online · Only you");
    await expect(arc).toHaveCount(0);
    await expect(mobileArc).toHaveCount(0);
    // A refreshed origin changes eligibility without changing either Guest's saved target.
    await Promise.all([first, second].map(async (client) => {
      await client.context().addCookies([{ name: "ollu.origin", value: "US", url: baseURL! }]);
      await client.reload();
      await expect(status(client)).toHaveText("3 online");
    }));
    await expect(status(voice)).toHaveText("3 online");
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
  await chooseCountry(page, "Brazil");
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
    await page.getByRole("radio", { name: "Video" }).click();
    await page.getByRole("radio", { name: "Text" }).click();
    await chooseCountry(page, "United States");

    async function expectUnitedStatesText() {
      for (const visitor of [page, tab, to]) {
        await expect(countrySelector(visitor)).toContainText("United States");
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
    await chooseCountry(page, "Brazil");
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
      await expect(countrySelector(visitor)).toContainText("Brazil");
      await expect(visitor.getByRole("radio", { name: "Voice" })).toBeChecked();
      await expect(status(visitor)).toHaveText("2 online", { timeout: 10_000 });
    }
    await expect(status(to)).toHaveText("1 online · Only you");
  } finally {
    await Promise.all([from.close(), to.close()]);
  }
});

test("the viewer represents their entire city while other cities see its full count", async ({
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
    const viewer = globe.getByRole("img", { name: "You · Salvador, Brazil" });
    const shared = globe.getByRole("img", { name: /Salvador, Brazil · \d+ online/ });
    const arc = globe.getByRole("img", { name: /Illustrative arc/ });
    await expect(viewer).toBeVisible({ timeout: 15_000 });
    await expect(globe.getByRole("img")).toHaveCount(1);
    await viewer.hover();
    await expect(globe.getByRole("tooltip")).toHaveText("You");
    // The count overlays the map and passes pointer events through to it.
    await globe.hover({ position: { x: 24, y: 24 } });
    await expect(globe.getByRole("tooltip")).toHaveCount(0);

    await visit(visitor, "sao-paulo");
    const other = globe.getByRole("img", { name: "São Paulo, Brazil · 1 online" });
    await expect(other).toBeVisible();
    await expect(viewer).toBeVisible();
    await expect(shared).toHaveCount(0);
    await expect(arc).toHaveAccessibleName("Illustrative arc · Brazil");
    await expect(globe.getByText("São Paulo · 1", { exact: true })).toBeVisible();
    await expect(globe.getByRole("img", { name: "Brazil · 3 online", exact: true })).toHaveCount(0);
    const visitorGlobe = visitor.getByRole("application");
    const destination = visitorGlobe.getByRole("img", { name: "Salvador, Brazil · 2 online" });
    await destination.hover();
    await expect(visitorGlobe.getByRole("tooltip")).toHaveText("Salvador, Brazil · 2 online");

    await neighbor.getByRole("radio", { name: "Voice" }).click();
    await expect(visitorGlobe.getByRole("img", { name: "Salvador, Brazil · 1 online" })).toBeVisible();
    await expect(shared).toHaveCount(0);
    await expect(other).toBeVisible();
    await expect(globe.getByText("São Paulo · 1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([neighbor.close(), visitor.close()]);
  }
});
