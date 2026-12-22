import { expect, test, type Page } from "@playwright/test";
import { chooseCountry, countrySelector } from "./country-selector";

test("selecting online land updates the target and only draws reciprocal routes", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.setTimeout(60_000);
  const other = await browser.newPage();
  const mode = isMobile ? "voice" : "video";
  async function visit(client: Page, city: string) {
    await client.context().addCookies([{ name: "ollu.origin", value: city, url: baseURL! }]);
    await client.addInitScript((value) => {
      localStorage.setItem("ollu.country-room", "BR");
      localStorage.setItem("ollu.mode", value);
    }, mode);
    await client.emulateMedia({ reducedMotion: "reduce" });
    await client.goto("/en");
    await expect(client.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/);
  }

  try {
    await Promise.all([visit(page, "salvador"), visit(other, "buenos-aires")]);
    const picker = countrySelector(page);
    await picker.click();
    await expect(page.getByRole("option", { name: "Argentina" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Venezuela" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    const globe = page.getByRole("application");
    await expect(globe).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
    await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
    const { width, height } = (await globe.boundingBox())!;
    const side = Math.min(width, height);
    const point = (x: number, y: number) => ({ x: width / 2 + x * side, y: height / 2 + y * side });
    const select = (position: { x: number; y: number }) =>
      isMobile ? globe.tap({ position }) : globe.click({ position });
    // Venezuela (unoccupied), South Atlantic, then inland Argentina in the Brazil view.
    await select(point(-0.126, -0.125));
    await select(point(0.089, 0.276));
    await expect(picker).toContainText("Brazil");
    const argentina = point(-0.112, 0.327);
    if (!isMobile) {
      await globe.hover({ position: argentina });
      await expect(globe.getByText("Argentina", { exact: true })).toBeVisible();
    }
    await select(argentina);
    await expect(picker).toContainText("Argentina");
    await expect(globe).toHaveAccessibleDescription(/31°S 64°W/);
    await expect(page.getByRole("radio", { name: isMobile ? "Voice" : "Video" })).toBeChecked();
    await expect(globe.getByRole("img", { name: "Illustrative arc · Argentina" })).toBeVisible();
    await expect(globe.getByText("Buenos Aires · 1", { exact: true })).toBeVisible();
    await chooseCountry(other, "Argentina");
    await expect(globe.getByText("AR · 0", { exact: true })).toBeVisible();
    await expect(globe.getByRole("img", { name: /Illustrative arc/ })).toHaveCount(0);
    await expect(picker).toContainText("Argentina");
    expect(await page.evaluate(() => localStorage.getItem("ollu.country-room"))).toBe("AR");
  } finally {
    await other.close();
  }
});
