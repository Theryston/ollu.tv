import { expect, type Page } from "@playwright/test";
import { countrySelector } from "./country-selector";

export async function exploreMap(page: Page, isMobile: boolean, label: string) {
  if (!isMobile) await page.setViewportSize({ width: 885, height: 720 });
  await page.goto("/en");
  const globe = page.getByRole("application", { name: label });
  await expect(globe).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
  await globe.scrollIntoViewIfNeeded();
  const { x, y, formY } = await globe.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2, formY: bounds.top - 80 };
  });

  if (isMobile) {
    const client = await page.context().newCDPSession(page);
    async function gesture(points: (progress: number) => { x: number; y: number }[]) {
      for (let step = 0; step <= 5; step++) {
        await client.send("Input.dispatchTouchEvent", {
          type: step === 0 ? "touchStart" : "touchMove",
          touchPoints: points(step / 5).map((point, id) => ({ ...point, id })),
        });
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    const fingers = (offset: number) => [{ x: x - offset, y }, { x: x + offset, y }];
    const viewport = () => page.evaluate(() => ({ scroll: window.scrollY, scale: window.visualViewport?.scale }));
    const before = await viewport();
    await gesture((t) => fingers(40 + 20 * t));
    await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*225%/);
    expect(await viewport()).toEqual(before);
    await gesture((t) => fingers(60 - 20 * t));
    await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);

    await gesture((t) => [{ x: x + 80 * t, y }]);
    await expect(globe).not.toHaveAccessibleDescription(/53°W/);
    await expect(globe).toHaveAccessibleDescription(/4°S \d+°W.*150%/);
    await gesture((t) => [{ x, y: y + 80 * t }]);
    await expect(globe).toHaveAccessibleDescription(/\d+°N \d+°W.*150%/);
    expect(await viewport()).toEqual(before);

    // Start above the map, clear of the browser's touch tolerance near the edge.
    await gesture((t) => [{ x, y: formY - 100 * t }]);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before.scroll);
  } else {
    await page.mouse.move(x, y);
    const before = await page.evaluate(() => window.scrollY);
    await page.mouse.wheel(0, -100);
    await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*175%/);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await page.mouse.wheel(0, 100);
    await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await page.mouse.down();
    await page.mouse.move(x + 80, y, { steps: 5 });
    await page.mouse.up();
  }

  await expect(globe).not.toHaveAccessibleDescription(/4°S 53°W/);
  await expect(countrySelector(page)).toContainText("Brazil");
  await expect(page.getByRole("radio", { name: "Text" })).toBeChecked();
  await page.getByRole("button", { name: "Center on Brazil" }).click();
  await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
}
