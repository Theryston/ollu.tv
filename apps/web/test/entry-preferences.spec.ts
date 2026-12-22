import { expect, test, type Page } from "@playwright/test";

const suggestionPath = "**/country-room/suggestion";

function choice(page: Page, group: string, name: string) {
  return page.getByRole("group", { name: group }).getByRole("radio", { name, exact: true });
}

async function setRequestLanguage(page: Page, preferences: string) {
  await page.route("**/", (route) =>
    route.continue({
      headers: { ...route.request().headers(), "accept-language": preferences },
    }),
  );
}

test("a supported browser preference localizes the entry screen", async ({ page }) => {
  await setRequestLanguage(page, "es-MX, pt-BR;q=0.9, en-US;q=0.8");
  await page.route(suggestionPath, (route) =>
    route.fulfill({ json: { countryRoom: "BR" } }),
  );
  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(choice(page, "Idioma da interface", "Português do Brasil")).toBeChecked();
  await expect(choice(page, "Sala por país", "Brasil")).toBeChecked();
  await expect(choice(page, "Sala por país", "Estados Unidos")).toBeVisible();
});

test("a manual Interface Language survives reload while the Country Room follows the latest suggestion", async ({ page }) => {
  let suggestedRoom = "US";
  await page.route(suggestionPath, (route) =>
    route.fulfill({ json: { countryRoom: suggestedRoom } }),
  );
  await page.goto("/");
  await expect(choice(page, "Country Room", "United States")).toBeChecked();

  await choice(page, "Interface Language", "Brazilian Portuguese").click();
  await expect(choice(page, "Sala por país", "Estados Unidos")).toBeChecked();

  suggestedRoom = "BR";
  await setRequestLanguage(page, "fr-FR");
  await Promise.all([page.waitForResponse(suggestionPath), page.reload()]);

  await expect(choice(page, "Idioma da interface", "Português do Brasil")).toBeChecked();
  await expect(choice(page, "Sala por país", "Brasil")).toBeChecked();
});

test("a manual Country Room survives a delayed suggestion and reload while the Interface Language follows the browser", async ({ page }) => {
  const suggestion = Promise.withResolvers<void>();
  await page.route(suggestionPath, async (route) => {
    await suggestion.promise;
    await route.fulfill({ json: { countryRoom: "BR" } });
  });

  await Promise.all([page.waitForRequest(suggestionPath), page.goto("/")]);
  const unitedStates = choice(page, "Country Room", "United States");
  await expect(choice(page, "Country Room", "Brazil")).toBeChecked();
  await unitedStates.click();

  const response = page.waitForResponse(suggestionPath);
  suggestion.resolve();
  await (await response).finished();
  await expect(unitedStates).toBeChecked();

  await setRequestLanguage(page, "pt-BR");
  await page.reload();

  await expect(choice(page, "Idioma da interface", "Português do Brasil")).toBeChecked();
  await expect(choice(page, "Sala por país", "Estados Unidos")).toBeChecked();
});

test("accepting the displayed Brazil choice wins over a delayed United States suggestion and survives reload", async ({ page }) => {
  const suggestion = Promise.withResolvers<void>();
  await page.route(suggestionPath, async (route) => {
    await suggestion.promise;
    await route.fulfill({ json: { countryRoom: "US" } });
  });

  await Promise.all([page.waitForRequest(suggestionPath), page.goto("/")]);
  const brazil = choice(page, "Country Room", "Brazil");
  await expect(brazil).toBeChecked();
  await brazil.click();

  const response = page.waitForResponse(suggestionPath);
  suggestion.resolve();
  await (await response).finished();
  await expect(brazil).toBeChecked();

  await page.reload({ waitUntil: "networkidle" });
  await expect(brazil).toBeChecked();
});

test("accepting the displayed language survives a change to the browser preference", async ({ page }) => {
  await Promise.all([page.waitForRequest(suggestionPath), page.goto("/")]);
  const english = choice(page, "Interface Language", "English");
  await expect(english).toBeChecked();
  await english.press("Space");

  await setRequestLanguage(page, "pt-BR");
  await page.reload();

  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(english).toBeChecked();
});

test("an open tab shows preference changes from another tab", async ({ page, context }) => {
  await Promise.all([page.waitForRequest(suggestionPath), page.goto("/")]);
  await choice(page, "Interface Language", "Brazilian Portuguese").click();
  await choice(page, "Sala por país", "Estados Unidos").click();

  const otherPage = await context.newPage();
  await otherPage.goto("/");
  await expect(choice(otherPage, "Idioma da interface", "Português do Brasil")).toBeChecked();
  await expect(choice(otherPage, "Sala por país", "Estados Unidos")).toBeChecked();
  await choice(otherPage, "Sala por país", "Brasil").click();
  await choice(otherPage, "Idioma da interface", "Inglês").click();

  await expect(choice(page, "Interface Language", "English")).toBeChecked();
  await expect(choice(page, "Country Room", "Brazil")).toBeChecked();
});

test.describe("first paint before hydration", () => {
  test.use({ javaScriptEnabled: false });

  test("the server renders the preferred supported Interface Language", async ({ page }) => {
    await setRequestLanguage(page, "fr-FR, en;q=0.4, pt-BR;q=0.8");
    await page.goto("/");

    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(choice(page, "Idioma da interface", "Português do Brasil")).toBeChecked();
    await expect(choice(page, "Sala por país", "Brasil")).toBeChecked();
  });
});

const viewports = [
  { width: 360, height: 740 },
  { width: 1280, height: 800 },
];

for (const viewport of viewports) {
  test.describe(`entry screen at ${viewport.width}px`, () => {
    test.use({ viewport, locale: "fr-FR" });

    test("both Country Room choices work independently of Interface Language", async ({ page }) => {
      await page.route(suggestionPath, (route) =>
        route.fulfill({ json: { countryRoom: "US" } }),
      );
      await page.goto("/");

      const english = choice(page, "Interface Language", "English");
      const brazil = choice(page, "Country Room", "Brazil");
      const unitedStates = choice(page, "Country Room", "United States");

      await expect(page.getByRole("group", { name: "Interface Language" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("group", { name: "Country Room" })).toBeInViewport({ ratio: 1 });
      await expect(english).toBeChecked();
      await expect(unitedStates).toBeChecked();

      await unitedStates.press("ArrowUp");
      await expect(brazil).toBeChecked();
      await expect(brazil).toBeFocused();
      await expect(english).toBeChecked();
      await unitedStates.click();
      await expect(unitedStates).toBeChecked();

      await choice(page, "Interface Language", "Brazilian Portuguese").click();
      const portuguese = choice(page, "Idioma da interface", "Português do Brasil");
      const brasil = choice(page, "Sala por país", "Brasil");
      const estadosUnidos = choice(page, "Sala por país", "Estados Unidos");

      await expect(page.getByRole("group", { name: "Idioma da interface" })).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole("group", { name: "Sala por país" })).toBeInViewport({ ratio: 1 });
      await expect(portuguese).toBeChecked();
      await expect(estadosUnidos).toBeChecked();

      await brasil.click();
      await expect(brasil).toBeChecked();
      await expect(portuguese).toBeChecked();
      await estadosUnidos.click();
      await expect(estadosUnidos).toBeChecked();

      const themeSelector = page.getByRole("combobox", { name: "Tema" });
      await themeSelector.selectOption({ label: "Escuro" });
      await expect(themeSelector).toHaveValue("dark");
      await expect(portuguese).toBeChecked();
      await expect(estadosUnidos).toBeChecked();

      await choice(page, "Idioma da interface", "Inglês").click();
      await expect(english).toBeChecked();
      await expect(unitedStates).toBeChecked();
    });
  });
}
