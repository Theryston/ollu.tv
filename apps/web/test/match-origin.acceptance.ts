import { expect, test } from "@playwright/test";
import { countrySelector } from "./country-selector";

test("a new country in another tab stops the search and an unknown country offers a fresh estimate", async ({
  context, page, baseURL,
}, info) => {
  test.setTimeout(45_000);
  const location = (value: string) => context.addCookies([{ name: "ollu.origin", value, url: baseURL! }]);
  await location("salvador");
  await page.addInitScript(() => {
    localStorage.setItem("ollu.country-room", "JP");
    localStorage.setItem("ollu.mode", "voice");
  });
  await page.goto("/en");
  const start = page.getByRole("button", { name: "Start chatting" });
  await expect(page.getByRole("status", { name: "Online now" })).toContainText("online");
  await start.click();
  await page.getByRole("checkbox", { name: /18/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  const searching = page.getByRole("heading", { name: "Searching" });
  await expect(searching).toBeVisible();

  const tab = await context.newPage();
  await tab.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await location("recife");
  await tab.goto("/pt-br");
  await expect(tab.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await expect(searching).toBeVisible();
  await location("CA");
  await tab.reload();
  const alert = page.locator("#entry").getByRole("alert");
  await expect(alert).toContainText("Your estimated country changed");
  await expect(tab.locator("#entry").getByRole("alert")).toContainText("Seu país estimado mudou");
  await expect(countrySelector(page)).toContainText("Japan");
  await expect(page.getByRole("radio", { name: "Voice" })).toBeChecked();
  await expect(start).toBeVisible();
  await start.press("Enter");
  await expect(searching).toBeVisible();

  await location("unknown");
  await tab.reload();
  await expect(alert).toContainText("estimate your country");
  const retry = tab.getByRole("button", { name: "Tentar novamente" });
  await expect(retry).toBeVisible();
  await retry.scrollIntoViewIfNeeded();
  const shots = process.env.OLLU_EVIDENCE_DIR;
  if (shots) await tab.screenshot({ path: `${shots}/unknown-origin-${info.project.name}.png` });
  await location("BR");
  await retry.click();
  await expect(tab.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await expect(tab.getByText("Japão · Voz", { exact: true })).toBeVisible();
  await expect(searching).toBeVisible();
  await tab.getByRole("button", { name: "Cancelar" }).click();
  await expect(start).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test("the local unknown-origin shortcut opens the simulator and lets the Guest search", async ({page, context, baseURL}) => {
  await context.addCookies([{ name: "ollu.origin", value: "unknown", url: baseURL! }]);
  await page.goto("/en");
  await expect(page.getByRole("button", { name: "Simulate presence" })).toBeVisible();
  const start = page.getByRole("button", { name: "Start chatting" });
  await start.click();
  await page.getByRole("checkbox", { name: /18/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Set test location" }).click();
  await page.getByRole("combobox", { name: "My location" }).click();
  await page.getByRole("option", { name: "Salvador · BR" }).click();
  await expect(page.getByRole("combobox", { name: "My location" })).toContainText("Salvador");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Set test location" })).toHaveCount(0);
  await start.click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
});
