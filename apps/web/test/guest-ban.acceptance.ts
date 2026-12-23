import { randomUUID } from "node:crypto";
import { test } from "./admin-helpers";
import { expect } from "@playwright/test";
import { revokeBrowserGuest } from "../../api/test/revoke-browser-guest";
import { visit } from "./match-helpers";

for (const locale of ["en", "pt-br"] as const) {
  test(`a banned Guest sees the restriction before Search and can retry after a lift in ${locale}`, async ({
    page, context, baseURL, admin,
  }, info) => {
    test.setTimeout(75000);
    const en = locale === "en";
    await page.emulateMedia({ colorScheme: en ? "light" : "dark", reducedMotion: "reduce" });
    await visit(page, baseURL!, "IS", "IS", locale);
    const confirmation = await context.request.post("http://127.0.0.1:3411/guest/confirm-age", {
      data: { ageConfirmed: true },
    });
    expect(confirmation.ok()).toBe(true);
    const guest = async () => (await context.cookies()).find(({ name }) => name === "ollu.guest")?.value;
    const token = await guest();
    expect(token).toBeTruthy();
    const until = new Date("2099-04-10T12:34:00Z");
    const start = page.locator("[data-start]");
    await revokeBrowserGuest(token!, en ? until : "infinity");
    try {
      if (!en) {
        await context.clearCookies({ name: "ollu.guest" });
        await page.reload();
      }
      await expect(page.getByRole("status", { name: /Online now|Online agora/ }))
        .toHaveText(en ? "Live count unavailable" : "Contagem indisponível", { timeout: 12_000 });
      await start.press("Enter");
      const dialog = page.getByRole("dialog", { name: en ? "You are banned" : "Você foi banido" });
      await expect(dialog).toBeVisible();
      await expect(page.locator("[data-search-actions]")).toHaveCount(0);
      await expect(dialog.getByRole("checkbox")).toHaveCount(0);
      if (en) {
        await expect(dialog).toContainText("2099");
        await expect(dialog.locator("time")).toHaveAttribute("datetime", until.toISOString());
      } else {
        await expect(dialog).toContainText("por tempo indeterminado");
      }
      await expect(dialog.getByRole("link")).toHaveCount(0);
      const appealButton = dialog.getByRole("button", { name: en ? "Appeal ban" : "Solicitar apelo" });
      await expect(appealButton).toHaveClass(/bg-primary/);
      await expect(dialog.locator('[data-variant="secondary"]')).toHaveText(en ? "Back to homepage" : "Voltar à página inicial");
      await appealButton.click();
      const note = randomUUID();
      await dialog.getByRole("textbox").fill(note);
      await dialog.getByRole("button", { name: en ? "Send appeal" : "Enviar apelo" }).click();
      await expect(dialog.getByRole("status")).toContainText(en ? "Appeal received" : "Apelo recebido");
      await page.keyboard.press("Escape");
      await start.press("Enter");
      await expect(dialog.getByRole("status")).toContainText(en ? "Appeal received" : "Apelo recebido");
      const reviewer = await context.newPage();
      await reviewer.goto("/" + locale + "/admin/appeals");
      await reviewer.locator("input[type=email]").fill(admin.email);
      await reviewer.locator("input[type=password]").fill(admin.password);
      await reviewer.locator("input[type=password]").press("Enter");
      const appeal = reviewer.getByRole("link").filter({ hasText: note });
      await expect(appeal).toBeVisible();
      await expect(appeal).toHaveCount(1);
      const output = process.env.OLLU_EVIDENCE_DIR;
      if (output) await reviewer.screenshot({ path: output + "/appeals-" + locale + "-" + info.project.name + ".png" });
      await appeal.click();
      await expect(reviewer.locator('a[href$="/bans"]')).toBeVisible();
      await reviewer.close();
      expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await page.screenshot({ path: `${shots}/guest-ban-${locale}-${info.project.name}.png` });
      await page.keyboard.press("Escape");
      await expect(start).toBeFocused();
    } finally {
      await revokeBrowserGuest((await guest())!, null);
    }
    await start.click();
    await expect(page.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();
    if (en) expect(await guest()).toBe(token);
    else expect(await guest()).not.toBe(token);
  });
}
