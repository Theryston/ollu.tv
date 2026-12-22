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
    await context.addCookies([{ name: "ollu.origin", value: "new-york", url: baseURL! }]);
    await peer.context().addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
    await Promise.all([page.goto("/en"), peer.goto("/pt-br")]);
    await page.getByRole("radio", { name: "Brazil" }).click();
    await page.getByRole("radio", { name: "Voice" }).click();
    await peer.getByRole("radio", { name: "Estados Unidos" }).click();
    await peer.getByRole("radio", { name: "Voz" }).click();
    await expect(status).toHaveText("2 online", { timeout: 10_000 });
    await expect(peerStatus).toHaveText("2 online");

    const globe = peer.getByRole("application");
    const arc = globe.getByRole("img", { name: "Arco ilustrativo · Estados Unidos" });
    const target = globe.getByText("New York · 1", { exact: true });
    const empty = globe.getByText("US · 0", { exact: true });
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
    const marker = globe.getByRole("img", { name: "New York, Estados Unidos · 1 online" });
    const viewer = globe.getByRole("img", { name: "Você · Salvador, Brasil" });
    await expect(marker).toBeVisible();
    await expect(viewer).toBeVisible();
    await peer.context().setOffline(false);
    await expect(peerStatus).toHaveText("1 online · Só você", { timeout: 10_000 });
    await expect(viewer).toBeVisible();
    await expect(arc).toHaveCount(0);
    await expect(target).toHaveCount(0);
    await expect(empty).toBeVisible();
    await expect(marker).toHaveCount(0);

    await page.getByRole("radio", { name: "Voice" }).click();
    await expect(status).toHaveText("2 online");
    await expect(arc).toBeVisible();
    await expect(target).toBeVisible();
    await expect.poll(moving).toBe(true);
    await peer.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(moving).toBe(false);
    await expect(marker).toBeVisible();
    await context.setOffline(true);
    await expect(status).toHaveText("Last count: 2 online · Reconnecting…");
    await page.getByRole("radio", { name: "United States" }).click();
    await expect(status).toHaveText("Reconnecting…");
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("dialog")).toContainText("United States · Voice");
    await page.keyboard.press("Escape");

    await context.setOffline(false);
    await expect(status).toHaveText(/^[1-9]\d* online/, { timeout: 10_000 });
    await expect(page.getByRole("radio", { name: "United States" })).toBeChecked();
    await expect(peerStatus).toHaveText("1 online · Só você");
    await expect(arc).toHaveCount(0);
    await expect(empty).toBeVisible();
  } finally {
    await peer.close();
  }
});
