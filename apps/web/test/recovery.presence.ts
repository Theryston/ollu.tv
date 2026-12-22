import { expect, test } from "@playwright/test";

test("interrupted counts stay with their group and recover automatically in both languages", async ({
  page, context, browser, baseURL,
}) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({
    viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, colorScheme: "dark",
  });
  const status = page.getByRole("status", { name: "Online now" });
  const peerStatus = peer.getByRole("status", { name: "Online agora" });
  try {
    await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
    await peer.context().addCookies([{ name: "ollu.origin", value: "PT", url: baseURL! }]);
    await Promise.all([page.goto("/en"), peer.goto("/pt-br")]);
    await page.getByRole("radio", { name: "United States" }).click();
    await page.getByRole("radio", { name: "Voice" }).click();
    await peer.getByRole("radio", { name: "Estados Unidos" }).click();
    await peer.getByRole("radio", { name: "Voz" }).click();
    await expect(status).toHaveText("2 online", { timeout: 10_000 });
    await expect(peerStatus).toHaveText("2 online");

    const globe = peer.getByRole("application");
    const arc = globe.getByRole("img", { name: "Arco ilustrativo · Estados Unidos" });
    const target = globe.getByText("US · 0", { exact: true });
    await globe.scrollIntoViewIfNeeded();
    await expect(arc).toBeVisible({ timeout: 15_000 });
    await expect(target).toBeVisible();
    const moving = () => arc.evaluate((graphic) =>
      graphic.getAnimations({ subtree: true }).some((animation) => animation.playState === "running"),
    );
    await expect.poll(moving).toBe(true);
    await peer.context().setOffline(true);
    await expect(peerStatus).toHaveText("Última contagem: 2 online · Reconectando…");
    await expect.poll(moving).toBe(false);
    await page.getByRole("radio", { name: "Text" }).click();
    await expect(status).toHaveText(/^[1-9]\d* online/);
    await expect(peerStatus).toHaveText("Última contagem: 2 online · Reconectando…");
    await peer.getByRole("button", { name: "Por local" }).tap();
    const dialog = peer.getByRole("dialog", { name: "Online por local" });
    const countries = dialog.getByRole("list", { name: "Países" }).getByRole("listitem");
    const cities = dialog.getByRole("list", { name: "Cidades" }).getByRole("listitem");
    await expect(dialog).toContainText("Última contagem: 2 online · Reconectando…");
    await expect(countries).toHaveText(["Brasil 1", "Portugal 1"]);
    await expect(cities).toHaveText(["Salvador, Brasil 1"]);
    await peer.context().setOffline(false);
    await expect(dialog).toContainText("1 online · Só você", { timeout: 10_000 });
    await expect(countries).toHaveText(["Portugal 1"]);
    await expect(cities).toHaveCount(0);
    await peer.keyboard.press("Escape");
    await expect(peerStatus).toHaveText("1 online · Só você");
    await expect(arc).toBeVisible();
    await expect(target).toBeVisible();
    const marker = globe.getByRole("img", { name: "Salvador, Brasil · 1 online" });
    await expect(marker).toHaveCount(0);

    await page.getByRole("radio", { name: "Voice" }).click();
    await expect(status).toHaveText("2 online");
    await expect(arc).toBeVisible();
    await expect.poll(moving).toBe(true);
    await peer.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(moving).toBe(false);
    await expect(marker).toBeVisible();
    await context.setOffline(true);
    await expect(status).toHaveText("Last count: 2 online · Reconnecting…");
    await page.getByRole("radio", { name: "Brazil" }).click();
    await expect(status).toHaveText("Reconnecting…");
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("dialog")).toContainText("Brazil · Voice");
    await page.keyboard.press("Escape");

    await context.setOffline(false);
    await expect(status).toHaveText(/^[1-9]\d* online/, { timeout: 10_000 });
    await expect(page.getByRole("radio", { name: "Brazil" })).toBeChecked();
    await expect(peerStatus).toHaveText("1 online · Só você");
  } finally {
    await peer.close();
  }
});
