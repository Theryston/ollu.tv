import { expect } from "@playwright/test";
import { chooseCountry, countrySelector, test } from "./country-selector";

test("the local simulator changes the origin and shares temporary visitors with other browsers", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(60_000);
  const mobile = await browser.newPage({
    viewport: { width: 320, height: 720 }, isMobile: true, hasTouch: true, colorScheme: "dark",
  });
  try {
    await mobile.context().addCookies([{ name: "ollu.origin", value: "BR", url: baseURL! }]);
    await Promise.all([page.goto("/en"), mobile.goto("/pt-br")]);
    for (const client of [mobile, page]) {
      await client.getByRole("radio", { name: /Voz|Voice/ }).click();
      await expect(client.getByRole("status", { name: /Online agora|Online now/ })).toHaveText(/^\d+ online/);
      await expect(client.locator("figcaption").getByRole("button")).toHaveCount(0);
    }
    const globe = mobile.getByRole("application");
    const peer = page.getByRole("application");
    const trigger = mobile.getByRole("button", { name: /Simular presença/ });
    const dialog = mobile.getByRole("dialog", { name: "Simular presença" });
    const picker = async (label: string, option: string) => {
      await dialog.getByRole("combobox", { name: label }).tap();
      await mobile.getByRole("option", { name: option, exact: true }).tap();
    };
    await expect(page.getByRole("button", { name: "Simulate presence" })).toBeVisible({ timeout: 15_000 });
    await expect(globe.getByRole("img", { name: "Você · Brasil" })).toBeVisible({ timeout: 15_000 });
    await trigger.tap();
    await picker("Minha localização", "Só o país");
    await picker("Escolha o país", "Portugal");
    await expect(dialog.getByRole("combobox", { name: "Escolha o país" })).toHaveText("Portugal");
    await picker("Minha localização", "Brasília · BR");
    await picker("Cidade dos visitantes", "Manaus · BR");
    await picker("Quantidade", "3");
    await dialog.getByRole("button", { name: "Adicionar" }).tap();
    await expect(dialog).toContainText("3 visitantes simulados");
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    await dialog.getByRole("button", { name: "Ver globo" }).tap();
    const marker = peer.getByRole("img", { name: "Manaus, Brazil · 3 online" });
    await expect(marker).toBeVisible();
    await expect(globe.getByRole("img", { name: "Você · Brasília, Brasil" })).toBeVisible();
    await mobile.getByRole("radio", { name: "Texto" }).tap();
    await expect(globe.getByRole("img", { name: /Manaus/ })).toHaveCount(0);
    await expect(marker).toBeVisible();
    await mobile.getByRole("radio", { name: "Voz" }).tap();
    await expect(globe.getByRole("img", { name: "Manaus, Brasil · 3 online" })).toBeVisible();
    await trigger.tap();
    await dialog.getByRole("button", { name: "Distribuir em 8 cidades" }).tap();
    await expect(dialog).toContainText("11 visitantes simulados");
    await expect(peer.getByRole("img", { name: "Manaus, Brazil · 4 online" })).toBeVisible();
    await picker("Minha localização", "Automática pelo IP");
    await dialog.getByRole("button", { name: "Remover todos" }).tap();
    await expect(dialog).toContainText("Nenhum visitante simulado");
    await dialog.getByRole("button", { name: "Ver globo" }).tap();
    await expect(globe.getByRole("img", { name: "Você · Brasil" })).toBeVisible();
    await expect(peer.getByRole("img", { name: /Manaus/ })).toHaveCount(0);

    await chooseCountry(mobile, "Estados Unidos");
    await trigger.tap();
    const target = "País que os visitantes procuram";
    await expect(dialog.getByRole("combobox", { name: target })).toHaveText("Brasil");
    await picker("Cidade dos visitantes", "Miami · US");
    await dialog.getByRole("button", { name: "Adicionar" }).tap();
    await expect(dialog).toContainText("3 visitantes simulados");
    await picker(target, "Estados Unidos");
    await dialog.getByRole("button", { name: "Adicionar" }).tap();
    await expect(dialog).toContainText("6 visitantes simulados");
    await dialog.getByRole("button", { name: "Ver globo" }).tap();
    await expect(globe.getByRole("img", { name: "Miami, Estados Unidos · 3 online" })).toBeVisible();
    await expect(mobile.getByRole("status", { name: "Online agora" })).toHaveText("4 online");
  } finally {
    await mobile.close();
  }
});

test("new destinations follow actual locations and disappear when the last visitor leaves", async ({
  page, baseURL,
}) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.context().addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.goto("/en");
  const globe = page.getByRole("application");
  const selector = countrySelector(page);
  const simulator = page.getByRole("button", { name: /Simulate presence/ });
  const dialog = page.getByRole("dialog");
  const pick = async (label: string, value: string) => {
    await dialog.getByRole("combobox", { name: label }).click();
    await page.getByRole("option", { name: value, exact: true }).click();
  };

  await expect(globe.getByRole("img", { name: "You · Salvador, Brazil" })).toBeVisible({ timeout: 15_000 });
  await simulator.click();
  await pick("Visitor city", "Tokyo · JP");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toContainText("1 simulated visitor");
  await pick("Visitor city", "Country only");
  await pick("Visitors’ location", "Iceland");
  await pick("Visitors’ target country", "Germany");
  await dialog.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog).toContainText("2 simulated visitors");
  await dialog.getByRole("button", { name: "View globe" }).click();
  await selector.click();
  await expect(page.getByRole("option", { name: "Iceland" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Germany" })).toHaveCount(0);
  await page.getByRole("option", { name: "Japan" }).click();
  await expect(globe).toHaveAccessibleDescription(/36°N 138°E/);
  await expect(globe.getByRole("img", { name: "Illustrative arc · Japan" })).toBeVisible();
  await expect(globe.getByText("Tokyo · 1", { exact: true })).toBeVisible();
  await expect(globe.getByRole("img", { name: /^You ·/ })).toHaveCount(0);
  await simulator.click();
  await dialog.getByRole("button", { name: "Remove all" }).click();
  await expect(dialog).toContainText("No simulated visitors");
  await dialog.getByRole("button", { name: "View globe" }).click();
  await expect(globe.getByText("JP · 0", { exact: true })).toBeVisible();
  await expect(selector).toContainText("Japan");
  await expect(selector).toContainText("0 online");
  await selector.click();
  await expect(page.getByRole("option", { name: /Japan|Iceland/ })).toHaveCount(0);
  await page.getByRole("option", { name: "Brazil" }).click();
  await expect(selector).toContainText("Brazil");
});
