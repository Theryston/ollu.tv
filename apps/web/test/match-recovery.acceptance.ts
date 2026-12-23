import { callTest } from "./call-test";
import { expect, test, type Page } from "@playwright/test";
import { enter } from "./match-helpers";

async function rejectCommand(page: Page, action: "start" | "cancel", occurrence: number, delay?: Promise<void>) {
  let attempts = 0;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
    const server = route.connectToServer();
    route.onMessage(async (message) => {
      if (typeof message === "string" && message.includes(`"action":"${action}"`)) {
        attempts++;
        if (attempts === occurrence) {
          const id = /^42(\d+)/.exec(message)![1];
          if (delay) await delay;
          return route.send(`43${id}[{"ok":false,"reason":"unavailable"}]`);
        }
      }
      server.send(message);
    });
  });
  return () => attempts;
}

test("a network interruption recovers the same search and match but never undoes Next", async ({
  page, context, browser, baseURL,
}, info) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await enter(page, baseURL!, "en", "salvador", "US", "text");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("Reconnecting");
    await enter(peer, baseURL!, "pt-br", "US", "BR", "text");
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await context.setOffline(false);
    const found = page.getByRole("heading", { name: "Match found" });
    const city = peer.getByText("Salvador, Brasil", { exact: true });
    await expect(found).toBeVisible({ timeout: 12_000 });
    await expect(city).toBeVisible();

    const draft = page.getByRole("textbox");
    const send = page.getByRole("button", { name: "Send", exact: true });
    const reply = peer.getByRole("button", { name: "Enviar", exact: true });
    await draft.fill("Before the interruption");
    await send.click();
    await expect(peer.getByRole("listitem")).toContainText("Before the interruption");
    await draft.fill("Still writing");
    await peer.getByRole("textbox").fill("Também estou aqui");
    await context.setOffline(true);
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toContainText("Before the interruption");
    }
    await expect(draft).toHaveValue("Still writing");
    await expect(peer.getByRole("textbox")).toHaveValue("Também estou aqui");
    await expect(send).toBeDisabled();
    await expect(reply).toBeDisabled();
    await expect(peer.getByText("O chat e as chamadas ainda não estão disponíveis nesta versão.")).toHaveCount(0);
    await expect(city).toBeVisible();
    await expect(peer.getByRole("button", { name: "Próximo", exact: true })).toBeInViewport();
    await expect(peer.getByRole("button", { name: "Sair", exact: true })).toBeInViewport();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/reconnecting-${info.project.name}.png` });
    await context.setOffline(false);
    await expect(found).toBeVisible({ timeout: 12_000 });
    await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    await expect(draft).toHaveValue("Still writing");
    await expect(draft).toBeEditable();
    await expect(peer.getByRole("textbox")).toHaveValue("Também estou aqui");
    await expect(send).toBeEnabled();
    await reply.click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toContainText(["Before the interruption", "Também estou aqui"]);
      await expect(guest.getByRole("listitem")).toHaveCount(2);
    }
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeInViewport();

    await peer.context().setOffline(true);
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(page.getByText("Chat and calls are unavailable in this release.")).toHaveCount(0);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await peer.context().setOffline(false);
    await expect(peer.getByRole("heading", { name: "Aguardando alguém novo" })).toBeVisible({ timeout: 12_000 });
    await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    await page.keyboard.press("Escape");
  } finally {
    await peer.close();
  }
});

test("a delayed resume retains the draft and reconciles a lost acknowledgment and missed replies in order", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(45_000);
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  const resume = Promise.withResolvers<void>();
  const snapshot = Promise.withResolvers<void>();
  let disconnect: (() => void) | undefined;
  let interrupted = false;
  let failHistory = true;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    disconnect = () => {
      interrupted = true;
      void server.close();
      void socket.close();
    };
    socket.onMessage(async (frame) => {
      if (typeof frame === "string" && frame.includes('"action":"resume"')) await resume.promise;
      if (interrupted && failHistory && typeof frame === "string" && frame.includes('"chat:history"')) {
        failHistory = false;
        const id = /^42(\d+)/.exec(frame)![1];
        return socket.send(`43${id}[{"ok":false,"reason":"unavailable"}]`);
      }
      server.send(frame);
    });
    server.onMessage((frame) => {
      if (interrupted && typeof frame === "string" && frame.includes('"status":"reconnecting"')) snapshot.resolve();
      if (!interrupted && typeof frame === "string" &&
        (frame.includes('"chat:changed"') || frame.includes('"text":"Saved once"'))) return;
      socket.send(frame);
    });
  });
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "US", "BR", "text"),
      enter(peer, baseURL!, "pt-br", "BR", "US", "text"),
    ]);
    const draft = page.getByRole("textbox");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await draft.fill("Saved once");
    await send.click();
    await expect(page.getByText("Sending…")).toBeVisible();
    await draft.fill("Keep editing");
    await expect(peer.getByRole("listitem")).toContainText("Saved once");
    for (const message of ["Um", "Dois"]) {
      await peer.getByRole("textbox").fill(message);
      await peer.getByRole("button", { name: "Enviar", exact: true }).click();
      await expect(peer.getByRole("listitem").last().locator("time")).toBeVisible();
    }
    disconnect!();
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    // Presence is back, but the Match has not yet confirmed control of the new socket.
    await snapshot.promise;
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(draft).toHaveValue("Keep editing");
    await expect(send).toBeDisabled();
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Leave", exact: true })).toBeDisabled();
    await expect(peer.getByRole("button", { name: "Sair", exact: true })).toBeEnabled();
    resume.resolve();
    await expect(send).toBeEnabled({ timeout: 10_000 });
    await expect(draft).toHaveValue("Keep editing");
    await expect(page.getByRole("listitem")).toContainText(["Saved once", "Um", "Dois"]);
    await expect(page.getByRole("listitem")).toHaveCount(3);
    await expect(page.getByText(/Sending…|Send failed/)).toHaveCount(0);
  } finally {
    resume.resolve();
    await peer.close();
  }
});

test("a partner automatically requeues after 15 seconds while the queue position lasts 30 seconds", async ({
  page, context, browser, baseURL,
}) => {
  test.setTimeout(65_000);
  const options = { viewport: page.viewportSize(), reducedMotion: "reduce" as const };
  const waiting = await browser.newPage(options);
  const peer = await browser.newPage(options);
  try {
    await enter(waiting, baseURL!, "en", "BR", "DE", "text");
    await expect(waiting.getByRole("heading", { name: "Searching" })).toBeVisible();
    const observer = await browser.newPage({ ...options, storageState: await waiting.context().storageState() });
    try {
      await observer.goto(new URL("/en", baseURL).href);
      await expect(observer.getByRole("button", { name: "Take control" })).toBeVisible();
      await enter(page, baseURL!, "en", "salvador", "US", "text");
      await enter(peer, baseURL!, "pt-br", "US", "BR", "text");
      await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
      await peer.getByRole("textbox").fill("Até logo");
      await peer.getByRole("button", { name: "Enviar", exact: true }).click();
      await expect(page.getByRole("listitem")).toContainText("Até logo");
      await page.getByRole("textbox").fill("Unfinished");

      const offline = performance.now();
      await Promise.all([context.setOffline(true), waiting.context().setOffline(true)]);
      const paused = observer.getByRole("heading", { name: "Search paused" });
      await expect(paused).toBeVisible();
      await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
      await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible({ timeout: 18_000 });
      expect(performance.now() - offline).toBeGreaterThanOrEqual(15_000);
      for (const guest of [page, peer]) {
        await expect(guest.getByRole("textbox")).toHaveCount(0);
        await expect(guest.getByText("Até logo")).toHaveCount(0);
      }
      await expect(peer.getByRole("button", { name: "Cancelar" })).toBeVisible();
      await expect(paused).toBeVisible();
      await expect(observer.getByRole("button", { name: "Start chatting" })).toBeVisible({ timeout: 18_000 });
      expect(performance.now() - offline).toBeGreaterThanOrEqual(30_000);

      await Promise.all([context.setOffline(false), waiting.context().setOffline(false)]);
      for (const guest of [page, waiting]) {
        await expect(guest.getByRole("button", { name: "Start chatting" })).toBeVisible({ timeout: 10_000 });
      }
    } finally {
      await observer.close();
    }
  } finally {
    await waiting.close();
    await peer.close();
  }
});

test("an unavailable automatic search can be retried manually without a retry loop", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  const starts = await rejectCommand(page, "start", 2);
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "NZ", "AU", "text"),
      enter(peer, baseURL!, "en", "AU", "NZ", "text"),
    ]);
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await peer.getByRole("button", { name: "Leave", exact: true }).click();
    const alert = page.getByRole("figure").getByRole("alert");
    await expect(alert).toContainText("Try again");
    await expect(page.getByRole("button", { name: "Back to homepage" })).toBeVisible();
    expect(starts()).toBe(2);
    await page.getByRole("button", { name: "Search again" }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(alert).toHaveCount(0);
    expect(starts()).toBe(3);
  } finally {
    await peer.close();
  }
});

callTest("canceling an automatic search still returns home if the server rejects it", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  const response = Promise.withResolvers<void>();
  const starts = await rejectCommand(page, "start", 2, response.promise);
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "NZ", "AU", "voice"),
      enter(peer, baseURL!, "en", "AU", "NZ", "voice"),
    ]);
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await peer.getByRole("button", { name: "Leave", exact: true }).click();
    await expect.poll(starts).toBe(2);
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    response.resolve();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: /try again/i })).toHaveCount(0);
    expect(starts()).toBe(2);
  } finally {
    response.resolve();
    await peer.close();
  }
});

test("Back while offline cancels before a waiting reciprocal Guest can match", async ({
  page, context, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  try {
    await enter(page, baseURL!, "en", "SE", "NO", "text");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("Reconnecting");
    await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused();
    await enter(peer, baseURL!, "en", "NO", "SE", "text");
    await expect(peer.getByRole("heading", { name: "Searching" })).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByRole("status", { name: "Online now" })).toHaveText(/^\d+ online/, { timeout: 10_000 });
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused();
    await expect(peer.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(page.locator("figcaption")).toContainText("NO · Text");
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("a failed Cancel offers a retry and leaves the current search responsive", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage();
  await rejectCommand(page, "cancel", 1);
  try {
    await enter(page, baseURL!, "en", "DK", "NL", "text");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("figure").getByRole("alert")).toContainText("Try again");
    await enter(peer, baseURL!, "en", "NL", "DK", "text");
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(page.getByRole("figure").getByRole("alert")).toHaveCount(0);
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused();
  } finally {
    await peer.close();
  }
});

test("a dropped Cancel frame cannot resume the Search", async ({ page, baseURL }) => {
  let dropped = false;
  let canceled = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
    const server = route.connectToServer();
    route.onMessage((message) => {
      if (typeof message === "string" && message.includes('"action":"cancel"')) {
        if (!dropped) {
          dropped = true;
          void server.close();
          void route.close();
          return;
        }
        canceled = true;
      }
      server.send(message);
    });
  });
  await enter(page, baseURL!, "en", "IS", "LU", "voice");
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("button", { name: "Start chatting" })).toBeFocused();
  await expect.poll(() => canceled, { timeout: 10_000 }).toBe(true);
  const observer = await page.context().newPage();
  await observer.goto(new URL("/en", baseURL).href);
  await expect(observer.getByRole("status", { name: "Online now" })).toContainText("online");
  await expect(observer.getByRole("button", { name: "Start chatting" })).toBeVisible();
});
