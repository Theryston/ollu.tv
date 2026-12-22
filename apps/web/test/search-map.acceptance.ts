import { expect, test } from "@playwright/test";
import { countrySelector } from "./country-selector";

test.use({ launchOptions: { args: ["--disable-webgl"] } });

test("the selected country stays active without an arc and respects reduced motion", async ({
  page, context, baseURL, isMobile,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "ID", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "AU"));
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.goto("/pt-br");
  const map = page.getByRole("application", { name: "Explorar o mapa 2D" });
  await expect(map.getByRole("img", { name: /^Você · Indonésia/ })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Começar a conversar" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await expect(map.getByText("AU · 0")).toBeVisible();
  await expect(map.getByRole("img", { name: /Arco/ })).toHaveCount(0);

  const bounds = (await map.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  if (isMobile) {
    const touch = await context.newCDPSession(page);
    const fingers = (distance: number) => [{ x: x - distance, y, id: 1 }, { x: x + distance, y, id: 2 }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(38) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(46) });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, -100);
  }
  const resume = page.getByRole("button", { name: "Voltar à busca" });
  await expect(resume).toBeInViewport();
  const land = () => page.screenshot({ clip: { x: x - 10, y: y - 10, width: 20, height: 20 } });
  await expect(page.getByRole("timer")).toHaveText(/00:0[1-9]/);
  const still = await land();
  await expect(page.getByRole("timer")).not.toHaveText(await page.getByRole("timer").innerText());
  expect(await land()).toEqual(still);
  // Keep the camera paused. Only the empty Country Room should sweep.
  await page.emulateMedia({ reducedMotion: "no-preference", colorScheme: "dark" });
  await expect.poll(land, { intervals: [100] }).not.toEqual(still);
  if (process.env.OLLU_EVIDENCE_DIR) {
    await test.info().attach("search-map", { body: await page.screenshot(), contentType: "image/png" });
  }
  // Move north from Australia and tap Indonesian land in western New Guinea.
  await map.press("ArrowUp");
  await map.press("ArrowUp");
  const position = { x: bounds.width / 2 + .038 * Math.min(bounds.width, bounds.height), y: bounds.height / 2 };
  if (isMobile) await map.tap({ position });
  else await map.click({ position });
  await expect(page.getByText("Indonésia · Texto", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Buscando" })).toBeVisible();
  await expect(resume).toHaveCount(0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 48, y, { steps: 3 });
  await page.mouse.up();
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(resume).toHaveCount(0);
  await page.goBack();
  await expect(countrySelector(page)).toContainText("Indonésia");
});
