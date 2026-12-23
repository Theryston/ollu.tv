import { randomUUID } from "node:crypto";
import { test } from "./admin-helpers";
import { expect } from "@playwright/test";
import { enter } from "./match-helpers";

test("both guests can report a recent conversation from home and retry without losing their comment", async ({
  admin, page, browser, baseURL,
}, info) => {
  test.setTimeout(75_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
  try {
    await enter(page, baseURL!, "en", "salvador", "US", "text");
    await enter(peer, baseURL!, "pt-br", "US", "BR", "text");
    await expect(page.getByRole("button", { name: "Leave", exact: true })).toBeVisible();
    await page.getByRole("textbox").fill("Synthetic review message");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByText("Synthetic review message")).toBeVisible();
    const image = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 80;
      canvas.height = 60;
      canvas.getContext("2d")!.fillRect(10, 10, 60, 40);
      return canvas.toDataURL().split(",")[1]!;
    });
    await page.locator('input[type="file"]').setInputFiles({ name: "test.png", mimeType: "image/png", buffer: Buffer.from(image, "base64") });
    await page.getByRole("checkbox", { name: "View once" }).click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toHaveCount(2);
    const conversations = "**/reports/conversations";
    // Keep the outage in place through remounts until the Guest can retry.
    await page.route(conversations, (route) => route.fulfill({ status: 503 }));
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    const retry = page.getByRole("button", { name: "Retry loading conversations" });
    await expect(retry).toBeVisible();
    await page.unroute(conversations);
    await retry.press("Enter");
    await expect(page.getByRole("button", { name: "Report a recent conversation" })).toBeVisible();
    await expect(peer.getByRole("button", { name: "Cancelar" })).toBeVisible();
    await peer.getByRole("button", { name: "Cancelar" }).click();
    const commentText = "Synthetic case " + randomUUID();
    for (const guest of [page, peer]) {
      const english = guest === page;
      const locale = english ? "en" : "pt-br";
      const open = guest.getByRole("button", { name: english ? "Report a recent conversation" : "Denunciar uma conversa recente" });
      await open.press("Enter");
      const dialog = guest.getByRole("dialog");
      const send = dialog.getByRole("button", { name: english ? "Submit report" : "Enviar denúncia" });
      await expect(send).toBeDisabled();
      await dialog.getByRole("radio", { name: english ? /United States/ : /Salvador, Brasil/ }).click();
      await expect(send).toBeDisabled();
      await dialog.getByRole("combobox").click();
      await guest.getByRole("option", { name: english ? "Other" : "Outro" }).click();
      const comment = dialog.getByRole("textbox");
      await comment.fill(commentText);
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await guest.screenshot({ path: `${shots}/report-${locale}-${info.project.name}.png` });
      await guest.route("**/reports", async (route) => {
        const saved = await route.fetch();
        expect(saved.ok()).toBe(true);
        await route.abort();
      }, { times: 1 });
      await send.click();
      await expect(dialog.getByRole("alert")).toBeVisible();
      await expect(comment).toHaveValue(commentText);
      await send.click();
      await expect(dialog.getByRole("status")).toHaveText(english ? "Report received." : "Denúncia recebida.");
      await guest.keyboard.press("Escape");
      await expect(open).toHaveCount(0);
    }
    const { email, password } = admin;
    await page.goto("/en/admin");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    for (const locale of ["en", "pt-br"]) {
      const en = locale === "en";
      if (!en) {
        await page.emulateMedia({ colorScheme: "dark" });
        await page.goto("/pt-br/admin");
      }
      await page.getByRole("navigation").getByText(en ? "Reports" : "Denúncias").click();
      const cases = page.getByRole("article").filter({ hasText: commentText });
      await expect(cases).toHaveCount(2);
      await page.getByRole("button", { name: en ? "Refresh" : "Atualizar" }).click();
      await expect(page.getByRole("button", { name: en ? "Refresh" : "Atualizar" })).toBeEnabled();
      await cases.first().getByRole("link").click();
      await expect(page).toHaveURL(/\/admin\/reports\/[a-f0-9-]+$/);
      await expect(cases.first()).toContainText(en ? "Reported guest" : "Pessoa denunciada");
      await expect(cases.first()).toContainText(en ? "Reporter" : "Quem denunciou");
      await expect(cases.first().locator("time")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const shots = process.env.OLLU_EVIDENCE_DIR;
      await page.screenshot({ animations: "disabled", fullPage: true, path: shots ? `${shots}/queue-${locale}-${info.project.name}.png` : info.outputPath("queue-" + locale + ".png") });
      await cases.first().getByRole("link", { name: en ? /Reported guest/ : /Pessoa denunciada/ }).click();
      await expect(page.getByText(en ? "Not banned" : "Sem banimento", { exact: true })).toBeVisible();
      await expect(page.getByText("Synthetic review message")).toHaveCount(0);
      await page.screenshot({ animations: "disabled", fullPage: true, path: info.outputPath("profile-" + locale + ".png") });
      await page.getByRole("link", { name: en ? /Review history/ : /Ver histórico/ }).first().press("Enter");
      await expect(page).toHaveURL(/\/admin\/conversations\/[a-f0-9-]+$/);
      await expect(page.getByText("Synthetic review message")).toBeVisible();
      const entries = page.getByRole("complementary").getByRole("listitem");
      const reviews = entries.filter({ hasText: en ? "Conversation history" : "Histórico da conversa" });
      await expect(reviews).toHaveCount(en ? 1 : 2);
      await expect(page.getByText(en ? /View once/ : /Visualização única/)).toBeVisible();
      const photo = en ? "Photo" : "Foto";
      await page.getByRole("button", { name: photo, exact: true }).click();
      await expect(page.getByRole("img", { name: photo })).toHaveJSProperty("naturalWidth", 80);
      await expect(page.getByText(en ? "Access log" : "Registro de acessos")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ animations: "disabled", fullPage: true, path: info.outputPath("history-" + locale + ".png") });
      if (!en) {
        await page.getByRole("button", { name: "Atualizar" }).click();
        await expect(reviews).toHaveCount(3);
        await expect(entries.filter({ hasText: "Anexo" })).toHaveCount(2);
      }
    }
  } finally {
    await peer.close();
  }
});
