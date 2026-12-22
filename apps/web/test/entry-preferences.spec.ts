import { expect, test } from "@playwright/test";

const suggestionPath = "**/country-room/suggestion";

test("a supported browser preference localizes the entry screen", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", {
      value: ["es-MX", "pt-BR", "en-US"],
    });
  });
  await page.route(suggestionPath, (route) =>
    route.fulfill({ json: { countryRoom: "BR" } }),
  );

  await page.goto("/");

  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.getByRole("combobox", { name: "Idioma da interface" })).toHaveValue("pt-BR");
  const roomSelector = page.getByRole("combobox", { name: "Sala por país" });
  await expect(roomSelector.locator("option")).toHaveText(["Brasil", "Estados Unidos"]);
});

test("a manual Interface Language survives reload while the Country Room follows the latest suggestion", async ({ page }) => {
  let suggestedRoom = "US";
  await page.route(suggestionPath, (route) =>
    route.fulfill({ json: { countryRoom: suggestedRoom } }),
  );
  await page.goto("/");
  await expect(page.getByRole("combobox", { name: "Country Room" })).toHaveValue("US");

  await page.getByRole("combobox", { name: "Interface Language" }).selectOption("pt-BR");
  await expect(page.getByRole("combobox", { name: "Sala por país" })).toHaveValue("US");

  suggestedRoom = "BR";
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", { value: ["fr-FR"] });
  });
  await Promise.all([page.waitForResponse(suggestionPath), page.reload()]);

  await expect(page.getByRole("combobox", { name: "Idioma da interface" })).toHaveValue("pt-BR");
  await expect(page.getByRole("combobox", { name: "Sala por país" })).toHaveValue("BR");
});

test("a manual Country Room survives a delayed suggestion and reload while the Interface Language follows the browser", async ({ page }) => {
  const suggestion = Promise.withResolvers<void>();
  await page.route(suggestionPath, async (route) => {
    await suggestion.promise;
    await route.fulfill({ json: { countryRoom: "BR" } });
  });

  await Promise.all([page.waitForRequest(suggestionPath), page.goto("/")]);
  const roomSelector = page.getByRole("combobox", { name: "Country Room" });
  await expect(roomSelector).toHaveValue("BR");
  await roomSelector.selectOption("US");

  const response = page.waitForResponse(suggestionPath);
  suggestion.resolve();
  await (await response).finished();
  await expect(roomSelector).toHaveValue("US");

  await page.addInitScript(() => {
    Object.defineProperty(navigator, "languages", { value: ["pt-BR"] });
  });
  await page.reload();

  await expect(page.getByRole("combobox", { name: "Idioma da interface" })).toHaveValue("pt-BR");
  await expect(page.getByRole("combobox", { name: "Sala por país" })).toHaveValue("US");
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

      const englishLanguageSelector = page.getByRole("combobox", { name: "Interface Language" });
      const englishRoomSelector = page.getByRole("combobox", { name: "Country Room" });
      await expect(englishLanguageSelector).toBeInViewport({ ratio: 1 });
      await expect(englishRoomSelector).toBeInViewport({ ratio: 1 });
      await expect(englishLanguageSelector).toHaveValue("en");
      await expect(englishRoomSelector).toHaveValue("US");

      await englishRoomSelector.selectOption({ label: "Brazil" });
      await expect(englishRoomSelector).toHaveValue("BR");
      await expect(englishLanguageSelector).toHaveValue("en");
      await englishRoomSelector.selectOption({ label: "United States" });
      await expect(englishRoomSelector).toHaveValue("US");

      await englishLanguageSelector.selectOption({ label: "Brazilian Portuguese" });
      const portugueseLanguageSelector = page.getByRole("combobox", { name: "Idioma da interface" });
      const portugueseRoomSelector = page.getByRole("combobox", { name: "Sala por país" });
      await expect(portugueseLanguageSelector).toBeInViewport({ ratio: 1 });
      await expect(portugueseRoomSelector).toBeInViewport({ ratio: 1 });
      await expect(portugueseLanguageSelector).toHaveValue("pt-BR");
      await expect(portugueseRoomSelector).toHaveValue("US");

      await portugueseRoomSelector.selectOption({ label: "Brasil" });
      await expect(portugueseRoomSelector).toHaveValue("BR");
      await expect(portugueseLanguageSelector).toHaveValue("pt-BR");
      await portugueseRoomSelector.selectOption({ label: "Estados Unidos" });
      await expect(portugueseRoomSelector).toHaveValue("US");

      const themeSelector = page.getByRole("combobox", { name: "Tema" });
      await themeSelector.selectOption({ label: "Escuro" });
      await expect(themeSelector).toHaveValue("dark");
      await expect(portugueseLanguageSelector).toHaveValue("pt-BR");
      await expect(portugueseRoomSelector).toHaveValue("US");

      await portugueseLanguageSelector.selectOption({ label: "Inglês" });
      await expect(englishLanguageSelector).toHaveValue("en");
      await expect(englishRoomSelector).toHaveValue("US");
    });
  });
}
