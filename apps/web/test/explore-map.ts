import { expect, type Page } from "@playwright/test";

export async function exploreMap(page: Page, isMobile: boolean, label: string) {
  if (!isMobile) await page.setViewportSize({ width: 885, height: 720 });
  await page.goto("/en");
  const globe = page.getByRole("application", { name: label });
  await expect(globe).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
  await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
  await globe.scrollIntoViewIfNeeded();
  const { x, y } = await globe.evaluate((element) => {
    const bounds = element.getBoundingClientRect();
    return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
  });

  if (isMobile) {
    const client = await page.context().newCDPSession(page);
    async function swipe(dx: number, dy: number) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchStart", touchPoints: [{ x, y }],
      });
      for (let step = 1; step <= 5; step++) {
        await client.send("Input.dispatchTouchEvent", {
          type: "touchMove",
          touchPoints: [{ x: x + dx * step / 5, y: y + dy * step / 5 }],
        });
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await swipe(80, 0);
    const before = await page.evaluate(() => window.scrollY);
    await swipe(0, -100);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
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
  await expect(page.getByRole("radio", { name: "Brazil" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Text" })).toBeChecked();
  await page.getByRole("button", { name: "Center on Brazil" }).click();
  await expect(globe).toHaveAccessibleDescription(/4°S 53°W.*150%/);
}
