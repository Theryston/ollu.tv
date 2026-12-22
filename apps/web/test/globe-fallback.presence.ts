import { expect, test, type Page } from "@playwright/test";

test.use({ launchOptions: { args: ["--disable-webgl"] } });

test("the 2D map follows real country totals, missing origins and reconnections", async ({
  page, baseURL, browser,
}) => {
  test.setTimeout(60_000);
  const mobile = await browser.newPage({
    viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, colorScheme: "dark",
  });
  const unknown = await browser.newPage();

  async function visit(visitor: Page, origin: string) {
    await visitor.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL! }]);
    await visitor.addInitScript(() => {
      localStorage.setItem("ollu.country-room", "BR");
      localStorage.setItem("ollu.mode", "video");
    });
    await visitor.goto(visitor === mobile ? "/pt-br" : "/en");
    const map = visitor.getByRole("application", { name: /Explore the 2D map|Explorar o mapa 2D/ });
    await expect(map).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
    await map.scrollIntoViewIfNeeded();
    return map;
  }

  const status = page.getByRole("status", { name: "Online now" });
  try {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    const map = await visit(page, "salvador");
    await expect(status).toHaveText("1 online · Only you");
    const arc = map.getByRole("img", { name: /Illustrative arc/ });
    await expect(map.getByRole("img")).toHaveAccessibleName("You · Salvador, Brazil");

    const peer = await visit(mobile, "PT");
    await expect(status).toHaveText("2 online");
    await expect(arc).toHaveAccessibleName("Illustrative arc · Portugal");
    await map.getByRole("img", { name: "Portugal · 1 online" }).hover();
    await expect(map.getByRole("tooltip")).toHaveText("Portugal · 1 online");
    await peer.getByRole("img", { name: "Salvador, Brasil · 1 online" }).tap();
    await expect(peer.getByRole("tooltip")).toHaveText("Salvador, Brasil · 1 online");
    await expect(peer.getByRole("img", { name: "Você · Portugal" })).toBeVisible();

    const anonymous = await visit(unknown, "unknown");
    await expect(status).toHaveText("3 online");
    await expect(anonymous.getByRole("img")).toHaveCount(2);
    for (const place of ["Salvador, Brazil", "Portugal"]) {
      await expect(anonymous.getByRole("img", { name: place + " · 1 online", exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "By location" }).press("Enter");
    const dialog = page.getByRole("dialog");
    const countries = dialog.getByRole("list", { name: "Countries" }).getByRole("listitem");
    await expect(countries).toHaveText(["Brazil 1", "Portugal 1"]);
    await expect(dialog.getByRole("list", { name: "Cities" }).getByRole("listitem")).toHaveText(["Salvador, Brazil 1"]);
    await page.keyboard.press("Escape");

    await page.context().setOffline(true);
    await expect(status).toHaveText("Last count: 3 online · Reconnecting…");
    await mobile.getByRole("radio", { name: "Texto" }).tap();
    await expect(arc).toHaveAccessibleName("Illustrative arc · Portugal");
    await page.context().setOffline(false);
    await expect(status).toHaveText("2 online", { timeout: 10_000 });
    await expect(map.getByRole("img")).toHaveAccessibleName("You · Salvador, Brazil");
    await page.getByRole("button", { name: "By location" }).click();
    await expect(countries).toHaveText(["Brazil 1"]);
    await page.keyboard.press("Escape");

    await page.getByRole("radio", { name: "United States" }).click();
    await expect(arc).toHaveAccessibleName("Illustrative arc · United States");
    await mobile.getByRole("radio", { name: "Vídeo" }).tap();
    await expect(peer.getByRole("img", { name: "Arco ilustrativo · Brasil" })).toBeVisible();
    await expect(peer.getByText("BR · 0", { exact: true })).toBeVisible();
    await page.getByRole("radio", { name: "Brazil" }).click();
    await expect(peer.getByText("Salvador · 1", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([mobile.close(), unknown.close()]);
  }
});
