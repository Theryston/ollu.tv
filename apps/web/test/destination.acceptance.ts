import { expect, test, type Page } from "@playwright/test";

async function visit(page: Page, baseURL: string, origin: string, target: string, locale = "en") {
  await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL }]);
  await page.addInitScript((room) => localStorage.setItem("ollu.country-room", room), target);
  await page.goto(new URL("/" + locale, baseURL).href);
  await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online");
  await expect(page.getByRole("application")).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
}

async function start(page: Page) {
  await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Continue|Continuar/ }).click();
}

async function capture(page: Page, state: string) {
  const folder = process.env.OLLU_EVIDENCE_DIR;
  if (folder) await page.screenshot({ path: `${folder}/${state}-${test.info().project.name}.png` });
}

test("a reservation concentrates on the territory and cancellation restores the illustrative arc", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    const replies: (() => void)[] = [];
    await peer.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        if (typeof message === "string" && message.includes('"action":"acknowledge"')) {
          replies.push(() => server.send(message));
        } else server.send(message);
      });
    });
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
    await page.keyboard.press("Escape");
  } finally {
    await peer.close();
  }
});

test("an immediate shared-city match has one point and stays centered in both languages", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce", colorScheme: "dark" });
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
      const globe = visitor.getByRole("application");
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
      await expect(visitor.getByRole("figure").getByText(/°/)).toHaveCount(0);
    }
    await capture(isMobile ? peer : page, "shared-city");
    await page.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await peer.close();
  }
});
