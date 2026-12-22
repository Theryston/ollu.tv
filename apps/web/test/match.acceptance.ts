import { expect, test, type Page } from "@playwright/test";

async function enter(page: Page, baseURL: string, locale: "en" | "pt-br", origin: string, target: string) {
  await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL }]);
  await page.addInitScript((room) => {
    localStorage.setItem("ollu.country-room", room);
    localStorage.setItem("ollu.mode", "video");
  }, target);
  await page.goto(new URL("/" + locale, baseURL).href);
  await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online");
  await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).click();
  await page.getByRole("checkbox", { name: /18/ }).check();
  await page.getByRole("button", { name: /Continue|Continuar/ }).click();
}

test("two independent browsers automatically confirm a Video match and can leave or search again", async ({
  page, browser, baseURL,
}, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    // Hold one real reply to observe the reservation before either side learns the result.
    const replies: (() => void)[] = [];
    await peer.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => {
        if (typeof message === "string" && message.includes('"action":"acknowledge"')) {
          replies.push(() => server.send(message));
        } else server.send(message);
      });
    });
    await enter(page, baseURL!, "en", "salvador", "US");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await enter(peer, baseURL!, "pt-br", "US", "BR");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    await expect(page.getByRole("heading", { name: "Connecting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Conectando" })).toBeVisible();
    await expect.poll(() => replies.length).toBe(1);
    if (shots) await page.screenshot({ path: `${shots}/connecting-${info.project.name}.png` });
    await page.keyboard.press("Escape");
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    replies.shift()!();
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect.poll(() => replies.length).toBe(1);
    replies.shift()!();
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    await expect(page.getByText("Chat and calls are unavailable in this release.")).toBeVisible();
    await expect(peer.getByText("Salvador, Brasil", { exact: true })).toBeVisible();
    if (shots) await peer.screenshot({ path: `${shots}/matched-${info.project.name}.png` });
    for (const visitor of [page, peer]) {
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible();
    await expect(peer.getByRole("button", { name: "Voltar à página inicial" })).toBeVisible();
    if (shots) await peer.screenshot({ path: `${shots}/departed-${info.project.name}.png` });
    await peer.getByRole("button", { name: "Buscar de novo" }).click();
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await peer.keyboard.press("Escape");
    await expect(peer.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("Next starts a fresh search and both recent partners can wait or cancel", async ({
  page, browser, baseURL,
}, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await enter(page, baseURL!, "en", "salvador", "US");
    await enter(peer, baseURL!, "pt-br", "US", "BR");
    const next = page.getByRole("button", { name: "Next", exact: true });
    await expect(next).toBeInViewport();
    await expect(peer.getByRole("button", { name: "Próximo", exact: true })).toBeInViewport();
    await next.press("Enter");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible();
    await peer.getByRole("button", { name: "Buscar de novo" }).click();
    await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Aguardando alguém novo" })).toBeVisible();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/recent-${info.project.name}.png` });
    await peer.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
  } finally {
    await peer.close();
  }
});
