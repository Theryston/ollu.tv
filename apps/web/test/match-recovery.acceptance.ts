import { expect, test, type Page } from "@playwright/test";

async function start(page: Page, baseURL: string, locale: "en" | "pt-br", origin: string, room: string) {
  await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL }]);
  await page.addInitScript((target) => {
    localStorage.setItem("ollu.country-room", target);
    localStorage.setItem("ollu.mode", "text");
  }, room);
  await page.goto(new URL("/" + locale, baseURL).href);
  await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online");
  await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).click();
  await page.getByRole("checkbox", { name: /18/ }).check();
  await page.getByRole("button", { name: /Continue|Continuar/ }).click();
}

test("a network interruption recovers the same search and match but never undoes Next", async ({
  page, context, browser, baseURL,
}, info) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await start(page, baseURL!, "en", "salvador", "US");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("Reconnecting");
    await start(peer, baseURL!, "pt-br", "US", "BR");
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await context.setOffline(false);
    const found = page.getByRole("heading", { name: "Match found" });
    const city = peer.getByText("Salvador, Brasil", { exact: true });
    await expect(found).toBeVisible({ timeout: 12_000 });
    await expect(city).toBeVisible();

    await context.setOffline(true);
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    await expect(city).toBeVisible();
    await expect(peer.getByRole("button", { name: "Próximo", exact: true })).toBeInViewport();
    await expect(peer.getByRole("button", { name: "Sair", exact: true })).toBeInViewport();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/reconnecting-${info.project.name}.png` });
    await context.setOffline(false);
    await expect(found).toBeVisible({ timeout: 12_000 });
    await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeInViewport();

    await peer.context().setOffline(true);
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await peer.context().setOffline(false);
    await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible({ timeout: 12_000 });
    await expect(peer.getByRole("button", { name: "Buscar de novo" })).toBeVisible();
    await page.keyboard.press("Escape");
  } finally {
    await peer.close();
  }
});

test("a partner can move on after 15 seconds while the queue position lasts 30 seconds", async ({
  page, context, browser, baseURL,
}) => {
  test.setTimeout(65_000);
  const options = { viewport: page.viewportSize(), reducedMotion: "reduce" as const };
  const waiting = await browser.newPage(options);
  const peer = await browser.newPage(options);
  try {
    await start(waiting, baseURL!, "en", "BR", "DE");
    await expect(waiting.getByRole("heading", { name: "Searching" })).toBeVisible();
    const observer = await browser.newPage({ ...options, storageState: await waiting.context().storageState() });
    try {
      await observer.goto(new URL("/en", baseURL).href);
      await expect(observer.getByRole("button", { name: "Take control" })).toBeVisible();
      await start(page, baseURL!, "en", "salvador", "US");
      await start(peer, baseURL!, "pt-br", "US", "BR");
      await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();

      const offline = performance.now();
      await Promise.all([context.setOffline(true), waiting.context().setOffline(true)]);
      const paused = observer.getByRole("heading", { name: "Search paused" });
      await expect(paused).toBeVisible();
      await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
      await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible({ timeout: 18_000 });
      expect(performance.now() - offline).toBeGreaterThanOrEqual(15_000);
      await expect(peer.getByRole("button", { name: "Buscar de novo" })).toBeVisible();
      await expect(paused).toBeVisible();
      await expect(observer.getByRole("button", { name: "Start chatting" })).toBeVisible({ timeout: 18_000 });
      expect(performance.now() - offline).toBeGreaterThanOrEqual(30_000);

      await Promise.all([context.setOffline(false), waiting.context().setOffline(false)]);
      for (const guest of [page, waiting]) {
        await expect(guest.getByRole("button", { name: "Start chatting" })).toBeVisible({ timeout: 10_000 });
      }
    } finally {
      await observer.close();
    }
  } finally {
    await waiting.close();
    await peer.close();
  }
});

test("Back while offline cancels before a waiting reciprocal Guest can match", async ({
  page, context, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  try {
    await start(page, baseURL!, "en", "SE", "NO");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("Reconnecting");
    await page.goBack();
    await start(peer, baseURL!, "en", "NO", "SE");
    await expect(peer.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused({ timeout: 10_000 });
    await expect(peer.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(page.locator("figcaption")).toContainText("NO · Text");
  } finally {
    await peer.close();
  }
});

test("a failed Cancel offers a retry and leaves the current search responsive", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  let rejected = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
    const server = route.connectToServer();
    route.onMessage((message) => {
      if (!rejected && typeof message === "string" && message.includes('"action":"cancel"')) {
        rejected = true;
        const id = /^42(\d+)/.exec(message)![1];
        return route.send(`43${id}[{"ok":false,"reason":"unavailable"}]`);
      }
      server.send(message);
    });
  });
  try {
    await start(page, baseURL!, "en", "DK", "NL");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("figure").getByRole("alert")).toContainText("Try again");
    await start(peer, baseURL!, "en", "NL", "DK");
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(page.getByRole("figure").getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused();
  } finally {
    await peer.close();
  }
});
