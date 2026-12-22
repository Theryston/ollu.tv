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
    const map = await visit(page, "new-york");
    await expect(status).toHaveText("1 online · Only you");
    const arc = map.getByRole("img", { name: /Illustrative arc/ });
    await expect(map.getByRole("img")).toHaveAccessibleName("You · New York, United States");

    const peer = await visit(mobile, "BR");
    await expect(mobile.getByRole("status", { name: "Online agora" })).toHaveText("1 online · Só você");
    await expect(status).toHaveText("1 online · Only you");
    await expect(arc).toHaveCount(0);
    const peerArc = peer.getByRole("img", { name: /Arco ilustrativo/ });
    await expect(peerArc).toHaveCount(0);
    await expect(peer.getByRole("img", { name: "Você · Brasil" })).toBeVisible();

    const anonymous = await visit(unknown, "unknown");
    await expect(unknown.getByRole("status", { name: "Online now" })).toHaveText("3 online");
    await expect(anonymous.getByRole("img")).toHaveCount(2);
    for (const place of ["New York, United States", "Brazil"]) {
      await expect(anonymous.getByRole("img", { name: place + " · 1 online", exact: true })).toBeVisible();
    }

    await mobile.getByRole("radio", { name: "Estados Unidos" }).tap();
    await expect(status).toHaveText("2 online");
    await expect(arc).toHaveCount(0);
    await expect(peerArc).toHaveAccessibleName("Arco ilustrativo · Estados Unidos");
    await map.getByRole("img", { name: "Brazil · 1 online" }).hover();
    await expect(map.getByRole("tooltip")).toHaveText("Brazil · 1 online");
    await peer.getByRole("img", { name: "New York, Estados Unidos · 1 online" }).tap();
    await expect(peer.getByRole("tooltip")).toHaveText("New York, Estados Unidos · 1 online");

    await page.context().setOffline(true);
    await expect(status).toHaveText("Last count: 2 online · Reconnecting…");
    await mobile.getByRole("radio", { name: "Texto" }).tap();
    await expect(arc).toHaveCount(0);
    await expect(map.getByRole("img", { name: "Brazil · 1 online" })).toBeVisible();
    await page.context().setOffline(false);
    await expect(status).toHaveText("1 online · Only you", { timeout: 10_000 });
    await expect(map.getByRole("img")).toHaveAccessibleName("You · New York, United States");
    await expect(anonymous.getByRole("img", { name: "Brazil · 1 online" })).toHaveCount(0);
    await expect(anonymous.getByRole("img", { name: "New York, United States · 1 online" })).toBeVisible();

    await page.getByRole("radio", { name: "United States" }).click();
    await expect(anonymous.getByRole("img", { name: "New York, United States · 1 online" })).toHaveCount(0);
    await mobile.getByRole("radio", { name: "Vídeo" }).tap();
    await expect(peer.getByText("US · 0", { exact: true })).toBeVisible();
    await expect(peerArc).toHaveCount(0);
    await page.getByRole("radio", { name: "Brazil" }).click();
    await expect(peer.getByText("New York · 1", { exact: true })).toBeVisible();
    await expect(peerArc).toHaveAccessibleName("Arco ilustrativo · Estados Unidos");
    await expect(arc).toHaveCount(0);
  } finally {
    await Promise.all([mobile.close(), unknown.close()]);
  }
});
