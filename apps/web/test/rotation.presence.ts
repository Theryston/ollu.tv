import { expect, type Locator } from "@playwright/test";
import { chooseCountry, test } from "./country-selector";

// Compare the curve's tip to the rendered marker, independently of the label.
async function endpoint(globe: Locator) {
  return globe.evaluate((surface) => {
    const path = surface.querySelector("svg path");
    if (!(path instanceof SVGPathElement)) return null;
    const tip = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM()!);
    for (const marker of surface.querySelectorAll('span[role="img"]')) {
      const rect = marker.getBoundingClientRect();
      if (Math.hypot(rect.x + rect.width / 2 - tip.x, rect.y + rect.height / 2 - tip.y) < 1) {
        return marker.getAttribute("aria-label")?.split(",")[0];
      }
    }
    return "off marker";
  });
}

test("the arc cycles through occupied cities only in the selected country", async ({ page, context, baseURL }) => {
  test.setTimeout(60_000);
  await context.addCookies([{ name: "ollu.origin", value: "salvador", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.mode", "voice"));
  await page.goto("/en");
  const globe = page.getByRole("application");
  const arc = globe.getByRole("img", { name: /Illustrative arc/ });
  const dialog = page.getByRole("dialog");
  const trigger = page.getByRole("button", { name: /Simulate presence/ });
  const add = async (cities: string[]) => {
    await trigger.click();
    for (const name of cities) {
      await dialog.getByRole("combobox", { name: "Visitor city" }).click();
      await page.getByRole("option", { name, exact: true }).click();
      await dialog.getByRole("button", { name: "Add", exact: true }).click();
      await expect(dialog.getByRole("button", { name: "Add", exact: true })).toBeEnabled();
    }
    await dialog.getByRole("button", { name: "View globe" }).click();
    await globe.scrollIntoViewIfNeeded();
  };
  async function verifyCycle(names: string[]) {
    await expect(arc).toBeVisible();
    const visited = new Set<string>();
    await expect.poll(async () => {
      const city = await endpoint(globe);
      if (city) visited.add(city);
      return [...visited].sort();
    }, { timeout: 4_000, intervals: [100] }).toEqual(names);
  }

  await add(["Salvador · BR", "Chicago · US", "Manaus · BR", "Recife · BR"]);
  await expect(globe.getByRole("img", { name: /^Salvador,/ })).toHaveCount(0);
  await verifyCycle(["Manaus", "Recife"]);

  await trigger.click();
  await dialog.getByRole("combobox", { name: "My location" }).click();
  await page.getByRole("option", { name: "Porto Alegre · BR" }).click();
  await dialog.getByRole("button", { name: "View globe" }).click();
  await page.getByRole("radio", { name: "Text" }).click();
  await chooseCountry(page, "United States");
  await expect(globe.getByText("US · 0", { exact: true })).toBeVisible();
  await expect(globe.getByRole("img", { name: "You · Porto Alegre, Brazil" })).toBeVisible();
  await add(["Brasília · BR", "Austin · US", "Miami · US"]);
  await verifyCycle(["Austin", "Miami"]);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => arc.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
  await trigger.click();
  await dialog.getByRole("button", { name: "Remove all" }).click();
  await dialog.getByRole("button", { name: "View globe" }).click();
  await expect(arc).toHaveCount(0);
  await expect(globe.getByText("US · 0", { exact: true })).toBeVisible();
});
