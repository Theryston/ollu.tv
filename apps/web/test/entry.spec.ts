import { expect } from "@playwright/test";
import { countrySelector, test } from "./country-selector";

for (const [path, locale, headline, start] of [
  ["/en", "en", "One room. One conversation.", "Start chatting"],
  ["/pt-br", "pt-BR", "Uma sala. Uma conversa.", "Começar a conversar"],
] as const) {
  test(`${path} shows the entry panel in ${locale} without horizontal scrolling`, async ({
    page,
  }) => {
    const response = await page.goto(path);

    expect(response?.status()).toBe(200);
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.getByRole("heading", { level: 1, name: headline })).toBeVisible();
    await expect(page.getByRole("button", { name: start })).toBeVisible();
    await expect(countrySelector(page)).toBeVisible();
    await expect(page.getByRole("radiogroup")).toHaveCount(1);
    await expect(page.getByRole("radio", { checked: true })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}

test("keyboard selection, age confirmation and recording disclosure precede video entry", async ({
  page, context, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "BR", url: baseURL! }]);
  await page.goto("/en");
  const country = countrySelector(page);
  await expect(country).toBeEnabled();
  await country.press("Enter");
  await page.getByRole("option", { name: "United States", exact: true }).press("Enter");
  await expect(country).toContainText("United States");
  await page.getByRole("radio", { name: "Text" }).focus();
  // Radix moves focus on the next task and selects while the arrow key is down.
  for (const name of ["Voice", "Video"]) {
    await page.keyboard.down("ArrowRight");
    const radio = page.getByRole("radio", { name });
    await expect(radio).toBeFocused();
    await page.keyboard.up("ArrowRight");
    await expect(radio).toBeChecked();
  }
  const video = page.getByRole("radio", { name: "Video" });

  const start = page.getByRole("button", { name: "Start chatting" });
  await start.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toHaveAccessibleName("Before you join");
  await expect(dialog).toContainText("United States");
  await expect(dialog).toContainText("Video");
  await expect(dialog).toContainText(/record/i);
  const next = dialog.getByRole("button", { name: "Continue" });
  await expect(next).toBeDisabled();
  await dialog.getByRole("checkbox", { name: /18/ }).press("Space");
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await start.press("Enter");
  await expect(dialog.getByRole("checkbox")).not.toBeChecked();
  await expect(next).toBeDisabled();
  await dialog.getByRole("checkbox").press("Space");
  await next.click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(start).toBeFocused();
  await expect(video).toBeChecked();

  await start.click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await expect(dialog.getByRole("checkbox")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
});

test("the footer opens safety information and restores focus on dismissal", async ({ page }) => {
  await page.goto("/en");
  const safety = page.getByRole("contentinfo").getByRole("button", { name: "Safety" });
  await safety.click();
  const dialog = page.getByRole("dialog", { name: "Conversation safety" });
  await expect(dialog).toContainText(/report/i);
  await expect(dialog).toContainText(/recordings of voice and video calls/);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(safety).toBeFocused();
});
