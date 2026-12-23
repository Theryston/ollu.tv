import { expect, test } from "@playwright/test";

test("the self view follows a drag, snaps inside the video and keeps its corner as chat resizes", async ({ page, isMobile }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const response = await page.goto("/en/preview/video");
  if (process.env.PLAYWRIGHT_BASE_URL) {
    const missing = response?.status() === 404 || await page.getByRole("heading", { name: "404" }).isVisible();
    test.skip(missing, "Demos are development-only.");
  }
  const tile = page.getByRole("button").filter({ has: page.getByAltText("Sample self view") });
  await expect(page.getByRole("heading", { name: "Match found", exact: true })).toBeFocused();
  await expect(tile).toBeInViewport({ ratio: 1 });
  const position = () => tile.evaluate((button) => {
    const stage = button.closest("[data-call-stage]")!.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return {
      x: box.left + box.width / 2, y: box.top + box.height / 2,
      left: box.left - stage.left, right: stage.right - box.right,
      top: box.top - stage.top, bottom: stage.bottom - box.bottom,
      stage: stage.toJSON() as DOMRect,
    };
  });
  const start = await position();
  const inset = start.right;
  expect(inset).toBeGreaterThan(0);
  expect(start.bottom).toBeCloseTo(inset, 0);

  const touch = isMobile ? await page.context().newCDPSession(page) : null;
  if (touch) {
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y }] });
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
  }
  async function move(x: number, y: number) {
    if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    else await page.mouse.move(x, y);
  }

  // Beyond the video, the tile stays contained and the pointer keeps control of it.
  await move(3, 3);
  await expect.poll(async () => (await position()).left).toBeCloseTo(inset, 0);
  expect((await position()).top).toBeCloseTo(inset, 0);
  const x = start.stage.left + start.stage.width / 3;
  const y = start.stage.top + start.stage.height / 3;
  await move(x, y);
  await expect.poll(async () => Math.abs((await position()).x - x)).toBeLessThan(2);
  expect(Math.abs((await position()).y - y)).toBeLessThan(2);
  if (touch) await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  else await page.mouse.up();
  await expect.poll(async () => (await position()).left).toBeCloseTo(inset, 0);
  expect((await position()).top).toBeCloseTo(inset, 0);
  const timer = await page.getByText("02:18", { exact: true }).boundingBox();
  expect(timer!.x).toBeGreaterThan(start.stage.left + start.stage.width / 2);

  await tile.press("ArrowDown");
  await page.getByRole("button", { name: /^(Show|Hide) chat$/ }).click();
  const resized = await position();
  expect(resized.left).toBeCloseTo(inset, 0);
  expect(resized.bottom).toBeCloseTo(inset, 0);
  expect(isMobile ? resized.stage.height : resized.stage.width).not.toEqual(isMobile ? start.stage.height : start.stage.width);
  const location = await page.getByText("Lisboa, Portugal", { exact: true }).boundingBox();
  expect(location!.x).toBeGreaterThan(resized.stage.left + resized.stage.width / 3);

  if (isMobile) await tile.tap();
  else await tile.press("Enter");
  expect((await position()).top).toBeCloseTo(inset, 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await tile.press("ArrowRight");
  await expect.poll(async () => (await position()).right).toBeCloseTo(inset, 0);
  expect((await position()).top).toBeCloseTo(inset, 0);
});
