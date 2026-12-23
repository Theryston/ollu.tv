import { execFileSync } from "node:child_process";
import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

test("an Administrator can set a deadline, reverse a Ban and lift a permanent Ban", async ({ admin, page }, info) => {
  const id = execFileSync("nub", ["test/create-visitor.ts"], {
    cwd: "../api", encoding: "utf8",
    env: { ...process.env, DATABASE_URL: process.env.PLAYWRIGHT_DATABASE_URL ?? "postgresql://ollu:ollu@127.0.0.1:54329/ollu" },
  }).trim();
  await page.goto("/en/admin/visitors/" + id);
  await page.getByLabel("E-mail", { exact: true }).fill(admin.email);
  await page.getByLabel("Password").fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator('a[href$="/bans"]').press("Enter");
  await expect(page).toHaveURL(new RegExp("/admin/visitors/" + id + "/bans$"));
  const reason = page.getByLabel("Reason", { exact: true });
  await reason.fill("Synthetic report");
  await page.locator('input[type="datetime-local"]').fill("2099-06-01T14:30");
  await page.getByRole("button", { name: "Ban visitor" }).click();
  await expect(page.getByText("Synthetic report", { exact: true })).toBeVisible();
  await page.getByRole("radio", { name: "Reverse ban" }).click();
  await reason.fill("Mistaken identity");
  await page.getByRole("button", { name: "Reverse ban" }).click();
  await expect(page.getByText("Mistaken identity")).toBeVisible();
  await page.getByRole("radio", { name: "Forever" }).click();
  await reason.fill("Second case");
  await page.getByRole("button", { name: "Ban visitor" }).click();
  await expect(page.getByText("Second case")).toBeVisible();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/pt-br/admin/visitors/" + id + "/bans");
  await expect(page.getByText("Second case")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("ban-history.png"), fullPage: true });
  await page.getByLabel("Motivo", { exact: true }).fill("Reviewed");
  await page.getByRole("button", { name: "Remover banimento" }).click();
  await expect(page.getByText("Reviewed")).toBeVisible();
  await page.locator('a[href$="/visitors/' + id + '"]').first().click();
  await expect(page.getByText("Sem banimento", { exact: true })).toBeVisible();
});
