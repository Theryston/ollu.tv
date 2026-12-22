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
