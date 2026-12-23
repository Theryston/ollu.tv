import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

test("advanced activity filters survive a reload and can be removed individually", async ({ page, admin }, info) => {
  test.setTimeout(60_000);
  await page.goto("/pt-br/admin/visitors");
  await page.locator("input[type=email]").fill(admin.email);
  await page.locator("input[type=password]").fill(admin.password);
  await page.locator("input[type=password]").press("Enter");
  const open = page.getByRole("button", { name: /Filtros avançados/ });
  await open.click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name=mode]').selectOption("video");
  await dialog.locator('[name=minutes]').fill("4");
  await dialog.locator('[name=country]').selectOption("BR");
  await dialog.locator('[name=city]').fill("Salvador");
  await dialog.locator('[name=media]').selectOption("once");
  await dialog.locator('[name=reports]').selectOption("sent");
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  const output = process.env.OLLU_EVIDENCE_DIR;
  if (output) await page.screenshot({ path: output + "/filters-" + info.project.name + ".png" });
  const pending = Promise.withResolvers<void>();
  await page.route(url => url.pathname === "/admin/visitors" && url.searchParams.has("city"), async route => {
    await pending.promise;
    await route.continue();
  });
  await dialog.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page).toHaveURL(/city=Salvador/);
  try {
    await expect(page.locator('[data-slot="skeleton"]').first()).toBeVisible();
  } finally {
    pending.resolve();
  }
  await page.reload();
  await expect(page.getByText("Nenhum visitante encontrado.")).toBeVisible();
  await page.getByRole("button", { name: "Remover Salvador" }).click();
  await expect(page).not.toHaveURL(/city=/);
  await expect(page).toHaveURL(/media=once/);
  await expect(page).toHaveURL(/minutes=4/);
  await page.getByRole("button", { name: "Limpar filtros" }).click();
  await expect(page).toHaveURL(/visitors$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
