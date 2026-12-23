import { execFileSync } from "node:child_process";
import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

test("a reviewer can resolve uncertainty and trace an automatic ban to its three reports", async ({ page, admin }, info) => {
  test.setTimeout(90_000);
  const mobile = info.project.name === "mobile";
  const locale = mobile ? "pt-br" : "en";
  const ids = execFileSync("nub", ["test/create-held-reports.ts"], { cwd: "../api", encoding: "utf8" }).trim().split(" ");
  await page.emulateMedia({ colorScheme: mobile ? "dark" : "light" });
  await page.goto("/" + locale + "/admin/reports");
  await page.locator("input[type=email]").fill(admin.email);
  await page.locator("input[type=password]").fill(admin.password);
  await page.locator("input[type=password]").press("Enter");
  const link = page.locator('a[href$="/reports/' + ids[0] + '"]');
  await expect(link).toContainText(mobile ? "Revisar identidade" : "Review reporter");
  await link.click();
  for (const [index, id] of ids.entries()) {
    if (index) await page.goto("/" + locale + "/admin/reports/" + id);
    const save = page.getByRole("button", { name: mobile ? "Salvar decisão" : "Save decision" });
    await expect(save).toBeDisabled();
    await page.getByRole("radio", { name: mobile ? "Confirmar denunciante distinto" : "Confirm a distinct reporter" }).click();
    await expect(page.getByText(/immediate ban|banimento imediato/)).toBeVisible();
    await save.click();
    await expect(page.getByText(index === 2 ? /Automatic ban applied|Banimento automático aplicado/ :
      /administrator confirmed|administração confirmou/)).toBeVisible();
  }
  await page.locator('a[href$="/bans"]').click();
  await expect(page.getByText(/Automatic ban · Level 1|Banimento automático · Nível 1/)).toBeVisible();
  for (const id of ids) await expect(page.locator('a[href$="/reports/' + id + '"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("automatic-ban.png"), fullPage: true });
});
