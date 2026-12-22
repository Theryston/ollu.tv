import { expect, test, type Page } from "@playwright/test";
import { countrySelector } from "./country-selector";
import { start, visit } from "./match-helpers";

async function capture(page: Page, name: string) {
  if (process.env.OLLU_EVIDENCE_DIR) {
    await test.info().attach(name, { body: await page.screenshot(), contentType: "image/png" });
  }
}

test("a search in an empty country fills the screen and keeps the live globe", async ({
  page, context, baseURL, isMobile,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "manaus", url: baseURL! }]);
  await page.addInitScript(() => {
    localStorage.setItem("ollu.country-room", "CL");
    localStorage.setItem("ollu.mode", "voice");
  });
  await page.emulateMedia({ colorScheme: isMobile ? "dark" : "light" });
  await page.goto(isMobile ? "/pt-br" : "/en");
  const figure = page.getByRole("figure");
  const viewer = figure.getByRole("img", { name: /^(You|Você) · Manaus, / });
  await expect(viewer).toBeVisible({ timeout: 15_000 });
  await expect(countrySelector(page)).toContainText("0 online");
  const connections: string[] = [];
  page.on("websocket", (socket) => {
    if (socket.url().includes("/socket.io/")) connections.push(socket.url());
  });
  const start = page.getByRole("button", { name: /Start chatting|Começar a conversar/ });
  await start.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /Continue|Continuar/ }).click();

  await expect.poll(() => figure.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  await expect(figure.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();
  await expect(figure.getByText(/Visitors may be browsing|Algumas pessoas só estão explorando/)).toHaveCount(0);
  await expect(figure.getByRole("timer")).toBeInViewport();
  const cancel = figure.getByRole("button", { name: /Cancel/ });
  await expect(cancel).toBeInViewport();
  await expect(cancel).toBeFocused();
  await expect(figure.getByRole("status", { name: /Online/ })).toContainText("1 online");
  await expect(figure.getByText("CL · 0")).toBeVisible();
  await expect(viewer).toBeVisible();
  await expect(figure.getByRole("img", { name: /Illustrative arc|Arco ilustrativo/ })).toHaveCount(0);
  await expect(countrySelector(page)).toHaveCount(0);
  await expect(figure.getByRole("timer")).not.toHaveText("00:00");
  await capture(page, "search-empty");
  await page.keyboard.press("Escape");
  await expect(start).toBeFocused();
  await expect(countrySelector(page)).toContainText("Chile");
  await expect(page.getByRole("radio", { name: /Voice|Voz/ })).toBeChecked();
  expect(connections).toEqual([]);
});

test("a returning Guest can cancel as the globe expands", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "ollu.origin", value: "rio", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "UY"));
  await page.goto("/en");
  const globe = page.getByRole("application");
  await expect(globe.getByRole("img", { name: /^You · Rio/ })).toBeVisible({ timeout: 15_000 });
  const confirmation = await page.request.post("http://127.0.0.1:3411/guest/confirm-age", {
    data: { ageConfirmed: true },
  });
  expect(confirmation.ok()).toBeTruthy();
  const start = page.getByRole("button", { name: "Start chatting" });
  await start.scrollIntoViewIfNeeded();
  // Observe the visible surface on the way to full screen. The same live
  // map must have an intermediate size before reaching the final one.
  const expanding = globe.evaluate((surface) => new Promise<boolean>((resolve) => {
    const heights = new Set<number>();
    const end = performance.now() + 4_000;
    function sample() {
      heights.add(Math.round(surface.getBoundingClientRect().height));
      if (!surface.isConnected || performance.now() > end) return resolve(false);
      if (heights.size >= 3) return resolve(true);
      requestAnimationFrame(sample);
    }
    sample();
  }));
  await start.click();
  expect(await expanding).toBe(true);
  const cancel = page.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeFocused();
  await capture(page, "search-expansion");
  await cancel.press("Enter");
  await expect(start).toBeFocused();
  await expect(countrySelector(page)).toContainText("Uruguay");
});

test("the camera follows illustrative activity while a visitor is only browsing", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage();
  const mode = isMobile ? "voice" : "text";
  async function browse(client: Page, city: string, target: string) {
    await client.context().addCookies([{ name: "ollu.origin", value: city, url: baseURL! }]);
    await client.addInitScript(([room, choice]) => {
      localStorage.setItem("ollu.country-room", room!);
      localStorage.setItem("ollu.mode", choice!);
    }, [target, mode]);
    await client.goto("/en");
  }

  let starts = 0;
  page.on("websocket", (socket) => socket.on("framesent", ({ payload }) => {
    if (typeof payload === "string" && payload.includes('"match:command"') && payload.includes('"action":"start"')) {
      starts++;
    }
  }));
  try {
    await page.emulateMedia({ colorScheme: isMobile ? "light" : "dark" });
    await Promise.all([browse(page, "bogota", "MX"), browse(peer, "mexico-city", "CO")]);
    const globe = page.getByRole("application");
    const arc = globe.getByRole("img", { name: "Illustrative arc · Mexico" });
    await expect(arc).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Start chatting" }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("timer")).toHaveText(/00:0[1-9]/);
    await expect(arc).toBeVisible();
    await expect(globe.getByText("Ciudad de México · 1")).toBeVisible();
    // The visible Earth and the map's labels must still share one center
    // once the initial move has finished.
    await expect.poll(() => globe.evaluate((surface) => {
      const canvas = surface.querySelector("canvas")?.getBoundingClientRect();
      if (!canvas || surface.getAttribute("aria-busy") !== "false") return Infinity;
      const bounds = surface.getBoundingClientRect();
      return Math.abs((canvas.left + canvas.right - bounds.left - bounds.right) / 2);
    })).toBeLessThan(1);
    const marker = globe.getByRole("img", { name: /^You · Bogotá/ });
    // The renderer can replace its labels while switching to the 2D map.
    // Compare visible samples only, keeping the same movement threshold.
    let before: number | undefined;
    await expect.poll(async () => {
      const position = await marker.boundingBox();
      if (!position) return 0;
      before ??= position.x;
      return Math.abs(position.x - before);
    }).toBeGreaterThan(1);
    await capture(page, "search-activity");
    await globe.press("ArrowRight");
    const resume = page.getByRole("button", { name: "Return to search" });
    await expect(resume).toBeVisible();
    await expect(marker).toBeVisible();
    const paused = await marker.boundingBox();
    expect(paused).not.toBeNull();
    const timer = page.getByRole("timer");
    await expect(timer).not.toHaveText(await timer.innerText());
    await expect.poll(() => marker.boundingBox()).toEqual(paused);
    await resume.click();
    await expect(resume).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(countrySelector(page)).toContainText("Mexico");
    expect(starts).toBe(1);
  } finally {
    await peer.close();
  }
});

test("selecting online land restarts the search before 20 seconds and while waiting for someone new", async ({
  page, browser, baseURL, isMobile,
}) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  const mode = isMobile ? "video" : "voice";
  const label = isMobile ? "Video" : "Voice";
  try {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: isMobile ? "dark" : "light" });
    await Promise.all([
      visit(page, baseURL!, "toronto", "CA", "en", mode),
      visit(peer, baseURL!, "austin", "CA", "pt-br", mode),
    ]);
    await start(page);
    const figure = page.getByRole("figure");
    const globe = figure.getByRole("application");
    const timer = figure.getByRole("timer");
    const searching = figure.getByRole("heading", { name: "Searching" });
    const canada = figure.getByText(`Canada · ${label}`, { exact: true });
    await expect(searching).toBeVisible();
    await expect(canada).toBeVisible();
    await expect(timer).toHaveText(/00:0[2-9]/);

    // The globe scales with the shorter side. Keep camera tracking still for these taps.
    async function select(x: number, y: number) {
      const { width, height } = (await globe.boundingBox())!;
      const side = Math.min(width, height);
      const position = { x: width / 2 + x * side, y: height / 2 + y * side };
      if (isMobile) await globe.tap({ position });
      else await globe.click({ position });
    }

    await select(0, 0); // Current country
    await select(.123, -.195); // Greenland, with no online Guests
    await select(-.203, .155); // Pacific Ocean
    await expect(canada).toBeVisible();
    expect(await timer.innerText()).toMatch(/00:0[2-9]/);
    await expect(figure.getByRole("button", { name: "Change country or mode" })).toHaveCount(0);
    const stayedExpanded = await figure.evaluateHandle((panel) => {
      let fullScreen = true;
      const observer = new ResizeObserver(() => {
        if (panel.clientWidth !== innerWidth || panel.clientHeight !== innerHeight) fullScreen = false;
      });
      observer.observe(panel);
      return () => {
        observer.disconnect();
        return fullScreen && panel.isConnected;
      };
    });
    await select(.048, .13); // Colorado
    await expect(figure.getByText(`United States · ${label}`, { exact: true })).toBeVisible();
    await expect(searching).toBeVisible();
    await expect(timer).toHaveText(/00:0[01]/);
    expect(await stayedExpanded.evaluate((check) => check())).toBe(true);
    await expect(globe.getByRole("img", { name: "Illustrative arc · United States" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("ollu.country-room"))).toBe("US");
    await capture(page, "search-new-country");

    await start(peer);
    await expect(figure.getByText("Austin, United States", { exact: true })).toBeVisible();
    await expect(peer.getByText("Toronto, Canadá", { exact: true })).toBeVisible();
    await figure.getByRole("button", { name: "Next", exact: true }).click();
    await peer.getByRole("button", { name: "Buscar de novo" }).click();
    await expect(figure.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    const viewer = globe.getByRole("img", { name: "You · Toronto, Canada" });
    if (isMobile) await viewer.tap();
    else await viewer.click();
    await expect(globe.getByRole("tooltip")).toHaveText("You");
    await select(-.075, -.167); // Inland Canada, away from the Toronto marker
    await expect(searching).toBeVisible();
    await expect(canada).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await figure.getByRole("button", { name: "Cancel" }).click();
    await expect(countrySelector(page)).toContainText("Canada");
    await expect(page.getByRole("radio", { name: label })).toBeChecked();
    await peer.getByRole("button", { name: "Cancelar" }).click();
  } finally {
    await peer.close();
  }
});
