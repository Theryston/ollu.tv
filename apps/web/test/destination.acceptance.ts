import { callTest } from "./call-test";
import { expect, test, type Page } from "@playwright/test";
import { holdAcknowledgments, start, visit } from "./match-helpers";
import { measureMotion } from "./measure-motion";
import { slowMovement } from "./slow-movement";

// The controlling tab opens the Conversation. A second tab keeps the
// confirmed destination visible, including after the opening animation.
async function observeDestination(controller: Page) {
  await expect(controller.getByRole("region", { name: /^(Conversation|Conversa)$/ })).toBeVisible();
  const observer = await controller.context().newPage();
  await observer.goto(controller.url());
  await expect(observer.getByRole("button", { name: /^(Take control|Assumir controle)$/ })).toBeVisible();
  await expect(observer.getByRole("application")).toHaveAttribute("aria-busy", "false");
  return observer;
}

async function loseContext(page: Page) {
  await page.getByRole("application").locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const extension = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("This browser cannot simulate context loss");
    extension.loseContext();
  });
}

async function capture(page: Page, state: string) {
  const folder = process.env.OLLU_EVIDENCE_DIR;
  if (!folder) return;
  if (state !== "reservation") {
    // Give the visible camera and the 2D map's sharpening pass time to settle.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 950)));
  }
  await page.screenshot({ path: `${folder}/${state}-${test.info().project.name}.png` });
}

test("a reservation concentrates on the territory and cancellation restores the illustrative arc", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    const replies = await holdAcknowledgments(peer);
    await Promise.all([
      visit(page, baseURL!, "salvador", "PT"),
      visit(peer, baseURL!, "lisboa", "BR", "pt-br"),
    ]);
    await start(page);
    const globe = page.getByRole("application");
    const arc = globe.getByRole("img", { name: "Illustrative arc · Portugal" });
    await expect(arc).toBeVisible();
    await start(peer);
    await expect(page.getByRole("heading", { name: "Connecting" })).toBeVisible();
    await expect.poll(() => replies.length).toBe(1);
    await expect(globe.getByRole("img", { name: "Connecting · Portugal" })).toBeVisible({ timeout: 2_000 });
    await expect(arc).toHaveCount(0);
    await expect(page.getByText(/Lisboa/)).toHaveCount(0);
    await capture(page, "reservation");
    await peer.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    replies.shift()!();
    await expect(arc).toBeVisible();
    await expect(page.getByText("Lisboa, Portugal", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await peer.getByRole("button", { name: "Começar a conversar" }).click();
    await expect.poll(() => replies.length).toBe(1);
    await expect(page.getByRole("heading", { name: "Connecting" })).toBeVisible();
    await expect(page.getByText("Lisboa, Portugal", { exact: true })).toHaveCount(0);
    replies.shift()!();
    await expect(page.getByText("Lisboa, Portugal", { exact: true })).toBeVisible();
    const observer = await observeDestination(page);
    await expect(observer.getByRole("application").getByText("You", { exact: true })).toBeVisible();
    await capture(observer, "route");
    await observer.close();
    await expect(page.getByRole("button", { name: "View globe" })).toHaveCount(0);
    await page.getByRole("button", { name: "Next", exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    await expect(arc).toBeVisible();
    await expect(page.getByRole("button", { name: "Return to search" })).toHaveCount(0);
    await page.keyboard.press("Escape");
  } finally {
    await peer.close();
  }
});

test("an immediate shared-city match has one point and stays centered in both languages", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peerContext = await browser.newContext({ viewport: page.viewportSize(), reducedMotion: "reduce", colorScheme: "dark" });
  const peer = await peerContext.newPage();
  try {
    await Promise.all([
      visit(page, baseURL!, "recife", "BR"),
      visit(peer, baseURL!, "recife", "BR", "pt-br"),
    ]);
    await start(peer);
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await start(page);
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    for (const [visitor, label] of [[page, "In your city"], [peer, "Na sua cidade"]] as const) {
      const observer = await observeDestination(visitor);
      const globe = observer.getByRole("application");
      await expect(globe.getByText(label)).toBeVisible();
      const marker = globe.getByRole("img");
      await expect(marker).toHaveCount(1);
      await expect(marker).toHaveAccessibleName(new RegExp(label + ".*Recife"));
      await expect.poll(() => marker.evaluate((point) => {
        const box = point.getBoundingClientRect();
        const area = point.closest("[role=application]")!.getBoundingClientRect();
        return Math.hypot(box.x + box.width / 2 - area.x - area.width / 2, box.y + box.height / 2 - area.y - area.height / 2);
      })).toBeLessThan(1);
      await expect(visitor.getByRole("button", { name: /^(Next|Próximo)$/ })).toBeInViewport();
      await expect(visitor.getByRole("button", { name: /Leave|Sair/, exact: true })).toBeInViewport();
      await expect(observer.getByRole("figure").getByText(/°/)).toHaveCount(0);
      if (visitor === (isMobile ? peer : page)) await capture(observer, "shared-city");
      await observer.close();
    }
    await page.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await peerContext.close();
  }
});

test("confirmation ends manual exploration and holds the distant city when its aggregate disappears", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peerContext = await browser.newContext({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  const peer = await peerContext.newPage();
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await Promise.all([
      visit(page, baseURL!, "salvador", "JP"),
      visit(peer, baseURL!, "tokyo", "BR"),
    ]);
    await start(page);
    const globe = page.getByRole("application");
    await expect(globe.getByRole("img", { name: "Illustrative arc · Japan" })).toBeVisible();
    await expect(page.getByRole("timer")).not.toHaveText("00:00");
    if (isMobile) await page.getByRole("button", { name: "Zoom in" }).tap();
    else await page.getByRole("button", { name: "Zoom in" }).click();
    await expect(page.getByRole("button", { name: "Return to search" })).toBeVisible();
    await start(peer);
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    const takeover = await observeDestination(page);
    await takeover.getByRole("button", { name: "Take control" }).click();
    await expect(page.getByRole("button", { name: "Take control" })).toBeVisible();
    const point = globe.getByRole("img", { name: "Match found · Tokyo" });
    await expect(point).toBeVisible();
    await expect(page.getByRole("button", { name: "Show destination" })).toHaveCount(0);
    await expect(globe.getByRole("img", { name: "Match found · Japan" })).toBeVisible();
    await expect(globe.getByRole("img", { name: /^You\b|Illustrative arc/ })).toHaveCount(0);
    await expect(page.getByText("Tokyo, Japan", { exact: true })).toBeVisible();
    await expect(takeover.getByRole("region", { name: "Conversation", exact: true })).toBeVisible();
    await expect(takeover.getByText("Chat and calls are unavailable in this release.")).toHaveCount(0);
    await expect(page.getByRole("figure").getByText(/°/)).toHaveCount(0);
    const status = page.getByRole("status", { name: "Online now" });
    const before = await status.innerText();
    await capture(page, "horizon");
    const moved = await peerContext.newPage();
    await visit(moved, baseURL!, "sydney", "BR");
    await expect(status).not.toHaveText(before);
    await expect(status).toHaveText(/^Room activity · [0-9]+ online$/);
    await expect(point).toBeVisible();
    await expect(page.getByText("Tokyo, Japan", { exact: true })).toBeVisible();
    await expect(globe.getByText(/Sydney/)).toHaveCount(0);
    await expect(takeover.getByText("Tokyo, Japan", { exact: true })).toBeVisible();
    await expect(page.getByRole("img", { name: "Match found · Japan" })).toBeVisible();
    await takeover.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await peerContext.close();
  }
});

test("a country-only match names the territory without inventing a city", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peerContext = await browser.newContext({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  const peer = await peerContext.newPage();
  try {
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await Promise.all([
      visit(page, baseURL!, "paris", "CA", "pt-br"),
      visit(peer, baseURL!, "CA", "FR"),
    ]);
    await start(page);
    const map = page.getByRole("application");
    await expect(map.getByRole("img", { name: /^Você/ })).toBeVisible();
    await start(peer);
    await expect(page.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    const remote = await observeDestination(peer);
    await expect(remote.getByRole("img", { name: "Match found · Paris" })).toBeVisible();
    await expect(remote.getByRole("img", { name: "Match found · France" })).toBeVisible();
    await remote.close();
    const observer = await observeDestination(page);
    const surface = observer.getByRole("application");
    const territory = surface.getByRole("img");
    await expect(territory).toHaveCount(1);
    await expect(territory).toHaveAccessibleName("Encontramos alguém · Canadá");
    await expect(page.getByRole("figure").getByText("Canadá", { exact: true })).toBeVisible();
    await expect(page.getByText("Na sua cidade")).toHaveCount(0);
    const next = page.getByRole("button", { name: "Próximo" });
    await expect(next).toBeInViewport();
    await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeInViewport();
    await loseContext(observer);
    await expect(surface).toHaveAccessibleName("Explorar o mapa 2D");
    await expect(surface).toHaveAttribute("aria-busy", "false");
    await expect(territory).toHaveAccessibleName("Encontramos alguém · Canadá");
    await expect(next).toBeInViewport();
    await capture(observer, "country-map");
    if (isMobile) await next.tap();
    else await next.press("Enter");
    await expect(page.getByRole("heading", { name: "Aguardando alguém novo" })).toBeVisible();
    await expect(map.getByRole("img", { name: /Encontramos alguém/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
  } finally {
    await peerContext.close();
  }
});

callTest("adaptive detail preserves the matched city, total and controls through the switch to 2D", async ({
  page, browser, baseURL, isMobile,
}) => {
  const mode = isMobile ? "voice" : "text";
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  let starts = 0;
  page.on("websocket", (socket) => socket.on("framesent", ({ payload }) => {
    if (typeof payload === "string" && payload.includes('"match:command"') && payload.includes('"action":"start"')) {
      starts++;
    }
  }));
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await Promise.all([
      visit(page, baseURL!, "bogota", "PE", "en", mode),
      visit(peer, baseURL!, "lima", "CO", "en", mode),
    ]);
    await start(peer);
    await start(page);
    const observer = await observeDestination(page);
    const surface = observer.getByRole("application");
    const city = "Match found · Lima";
    const marker = surface.getByRole("img", { name: city });
    const next = page.getByRole("button", { name: "Next", exact: true });
    const status = observer.getByRole("status", { name: "Online now" });
    await expect(surface).toHaveAccessibleName("Explore the globe");
    await expect(marker).toBeVisible();
    await expect(marker).not.toHaveCSS("box-shadow", "none");
    const before = await status.innerText();
    await observer.emulateMedia({ reducedMotion: "no-preference" });
    await slowMovement(surface, 2_100, city);
    await expect(surface).toHaveAttribute("aria-busy", "false");
    await expect(marker).toHaveCSS("box-shadow", "none");
    await expect(status).toHaveText(before);
    await expect(next).toBeInViewport();
    await slowMovement(surface, 3_000);
    const map = observer.getByRole("application", { name: "Explore the 2D map" });
    await expect(map).toHaveAttribute("aria-busy", "false");
    await observer.getByRole("button", { name: "Show destination" }).click();
    await expect(marker).toBeVisible();
    await expect(map.getByRole("img", { name: "Match found · Peru" })).toBeVisible();
    await expect(status).toHaveText(before);
    await expect(next).toBeInViewport();
    await expect(page.getByText("Lima, Peru", { exact: true })).toBeVisible();
    await expect(observer.getByRole("button", { name: "Show destination" })).toHaveCount(0);
    expect(starts).toBe(1);
    await capture(observer, "adaptive");
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(peer.getByRole("heading", { name: "Searching" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

// Opt in for a clean measurement run, without tracing or screenshots.
if (process.env.OLLU_MEASURE_MOTION) {
  test("sample visible movement during the three phases", async ({ page, browser, baseURL }) => {
    test.setTimeout(60_000);
    const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
    try {
      await Promise.all([
        visit(page, baseURL!, "lisboa", "AO"),
        visit(peer, baseURL!, "luanda", "PT"),
      ]);
      const globe = page.getByRole("application");
      await expect(globe.getByRole("img", { name: "Illustrative arc · Angola" })).toBeVisible();
      if (process.env.OLLU_MEASURE_MOTION === "map") {
        await loseContext(page);
        await expect(globe).toHaveAccessibleName("Explore the 2D map");
        await expect(globe).toHaveAttribute("aria-busy", "false");
      }
      const [expansion] = await Promise.all([measureMotion(page, "expansion"), start(page)]);
      await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
      const tracking = await measureMotion(page, "tracking");
      for (let step = 0; step < 3; step++) await globe.press("ArrowRight");
      const [confirmation] = await Promise.all([measureMotion(page, "confirmation"), start(peer)]);
      await expect(page.getByText("Luanda, Angola", { exact: true })).toBeVisible();
      console.log(JSON.stringify({ chromium: browser.version(), expansion, tracking, confirmation }));
      await page.getByRole("button", { name: "Leave", exact: true }).click();
    } finally {
      await peer.close();
    }
  });
}
