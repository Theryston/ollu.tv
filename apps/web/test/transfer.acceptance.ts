import { expect, test } from "@playwright/test";
import { enter } from "./match-helpers";

test("taking control restores history and a late acknowledgment cannot send or fetch from the old tab", async ({
  page, context, browser, baseURL,
}, info) => {
  test.setTimeout(45_000);
  const partner = await browser.newPage({ reducedMotion: "reduce" });
  const acknowledge = Promise.withResolvers<void>();
  const stale: string[] = [];
  let transferred = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    let pending: string | undefined;
    socket.onMessage((frame) => {
      if (typeof frame === "string") {
        if (frame.includes('"chat:send"')) pending = /^42(\d+)/.exec(frame)![1];
        const operation = /"(chat:send|chat:history)"/.exec(frame)?.[1];
        if (transferred && operation) stale.push(operation);
      }
      server.send(frame);
    });
    server.onMessage(async (frame) => {
      if (pending && typeof frame === "string" && frame.startsWith(`43${pending}[`)) await acknowledge.promise;
      socket.send(frame);
    });
  });
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "CA", "JP", "text"),
      enter(partner, baseURL!, "en", "JP", "CA", "text"),
    ]);
    const tab = await context.newPage();
    await tab.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
    await tab.goto("/pt-br");
    const take = tab.getByRole("button", { name: "Assumir controle" });
    await expect(take).toBeVisible();
    const draft = page.getByRole("textbox");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await draft.fill("Saved before transfer");
    await send.click();
    await expect(partner.getByRole("listitem")).toContainText("Saved before transfer");
    await expect(tab.getByText("Saved before transfer")).toHaveCount(0);
    await draft.fill("Queued in the original tab");
    await send.click();
    await draft.fill("Local draft");
    await take.click();
    await expect(tab.getByRole("listitem")).toContainText("Saved before transfer");
    await expect(tab.getByRole("textbox")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Take control" })).toBeVisible();
    await expect(draft).toHaveCount(0);
    transferred = true;
    acknowledge.resolve();
    await tab.getByRole("textbox").fill("Na nova aba");
    await tab.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(partner.getByRole("listitem").last()).toContainText("Na nova aba");
    await partner.getByRole("textbox").fill("Private reply");
    await partner.getByRole("button", { name: "Send", exact: true }).click();
    for (const current of [tab, partner]) {
      await expect(current.getByRole("listitem")).toContainText(["Saved before transfer", "Na nova aba", "Private reply"]);
      await expect(current.getByRole("listitem")).toHaveCount(3);
    }
    await expect(page.getByText("Private reply")).toHaveCount(0);
    expect(stale).toEqual([]);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await tab.screenshot({ path: `${shots}/chat-transfer-${info.project.name}.png` });
  } finally {
    acknowledge.resolve();
    await partner.close();
  }
});

test("one tab takes over a search, responds in the background and hands the same match back", async ({
  page, context, browser, baseURL,
}, info) => {
  const shots = process.env.OLLU_EVIDENCE_DIR;
  await enter(page, baseURL!, "en", "US", "BR", "voice");
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  const tab = await context.newPage();
  await tab.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await tab.goto("/pt-br");
  await expect(tab.getByText("Brasil · Voz", { exact: true })).toBeVisible();
  const home = await page.title();
  const localizedHome = await tab.title();
  await expect(tab.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  await expect(tab.getByRole("button", { name: "Começar a conversar" })).toHaveCount(0);
  await tab.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  const take = tab.getByRole("button", { name: "Assumir controle" });
  await expect(take).toBeInViewport();
  await expect(tab.getByRole("application")).toHaveAttribute("aria-busy", "false");
  if (shots) await tab.screenshot({ path: `${shots}/observer-${info.project.name}.png` });
  await take.press("Enter");
  await expect(tab.getByRole("button", { name: "Cancelar" })).toBeVisible();
  const retake = page.getByRole("button", { name: "Take control" });
  await expect(retake).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await page.bringToFront();
  const partner = await browser.newPage({ viewport: page.viewportSize() });
  try {
    await enter(partner, baseURL!, "en", "salvador", "US", "voice");
    await expect(partner.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(tab.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    await expect(tab).toHaveTitle("Encontramos alguém — Ollu.tv");
    await expect(page).toHaveTitle("Match found — Ollu.tv");
    await expect(page.getByText("Salvador, Brazil", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave", exact: true })).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/transfer-${info.project.name}.png` });
    await retake.click();
    await expect(take).toBeVisible();
    await expect(tab.getByRole("button", { name: "Sair", exact: true })).toHaveCount(0);
    await expect(page.getByText("Salvador, Brazil", { exact: true })).toBeVisible();
    await partner.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(tab.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await expect(take).toBeVisible();
    await expect(tab.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(tab.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
    await expect(page).toHaveTitle(home);
    await expect(tab).toHaveTitle(localizedHome);
    await expect(partner).toHaveTitle(home);
  } finally {
    await partner.close();
  }
});
