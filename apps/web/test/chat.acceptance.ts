import { callTest } from "./call-test";
import { expect, test, type Page } from "@playwright/test";
import type { Mode } from "@ollu/contracts";
import { enter } from "./match-helpers";

async function meet(page: Page, peer: Page, baseURL: string, mode: Mode) {
  await Promise.all([
    enter(page, baseURL, "en", "FR", "ES", mode),
    enter(peer, baseURL, "pt-br", "ES", "FR", mode),
  ]);
  for (const guest of [page, peer]) {
    await expect(guest.getByRole("heading", { name: /Match found|Encontramos alguém/ })).toBeVisible();
  }
}

async function sendAboveKeyboard(page: Page, mode: Mode) {
  const room = page.getByRole("region", { name: "Conversation", exact: true });
  const box = room.getByRole("textbox");
  const next = room.getByRole("button", { name: "Next", exact: true });
  const height = Math.round(page.viewportSize()!.height * 0.55);
  const offset = 36;
  await expect(box).toBeFocused();
  await expect(next).toBeInViewport();
  // Emulated touch input doesn't open an OS keyboard. Shrink only the visual
  // viewport, then pan it independently as browsers do to reveal the caret.
  await page.evaluate((height) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "height", { configurable: true, value: height });
    viewport.dispatchEvent(new Event("resize"));
  }, height);
  await expect(next).toBeHidden();
  await page.evaluate((offset) => {
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, "offsetTop", { configurable: true, value: offset });
    viewport.dispatchEvent(new Event("scroll"));
  }, offset);
  await expect.poll(() => room.boundingBox()).toMatchObject({ y: offset, height });
  const input = (await box.boundingBox())!;
  const gap = offset + height - input.y - input.height;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(16);
  const shots = process.env.OLLU_EVIDENCE_DIR;
  if (shots) await room.screenshot({ animations: "disabled", path: `${shots}/keyboard-${mode}.png` });
  await room.getByRole("button", { name: "Send", exact: true }).tap();
  await expect(box).toBeFocused();
  await expect(box).toHaveValue("");
  await expect(room.getByRole("listitem").last()).toBeInViewport({ ratio: 1 });
  await expect(next).toBeHidden();

  // Android can dismiss the keyboard while leaving the textarea focused.
  await page.evaluate(() => {
    const viewport = window.visualViewport!;
    Reflect.deleteProperty(viewport, "height");
    Reflect.deleteProperty(viewport, "offsetTop");
    viewport.dispatchEvent(new Event("resize"));
  });
  await expect(next).toBeInViewport({ ratio: 1 });
  await expect.poll(() => room.boundingBox()).toMatchObject({ y: 0, height: page.viewportSize()!.height });
  // Chrome hides its bottom toolbar with the keyboard. Let it resize the
  // layout too, otherwise the reported visual height excludes that toolbar.
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /interactive-widget=resizes-content/);
  const original = page.viewportSize()!;
  await page.setViewportSize({ ...original, height });
  await expect(next).toBeHidden();
  await expect.poll(async () => Math.round((await room.boundingBox())!.height)).toBe(height);
  await page.setViewportSize(original);
  await expect(next).toBeInViewport({ ratio: 1 });
}

test("failed history refresh keeps the cached chat and draft until a successful retry", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(50_000);
  const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark" });
  let unavailable = false;
  await page.routeWebSocket(url => url.pathname === "/socket.io/", socket => {
    const server = socket.connectToServer();
    socket.onMessage(packet => {
      if (unavailable && typeof packet === "string" && packet.includes('"chat:history"')) {
        const ack = /^42(\d+)/.exec(packet)![1];
        return socket.send(`43${ack}[{"ok":false,"reason":"unavailable"}]`);
      }
      server.send(packet);
    });
  });
  try {
    await meet(page, peer, baseURL!, "text");
    const send = peer.getByRole("button", { name: "Enviar", exact: true });
    await peer.getByRole("textbox").fill("First message");
    await send.click();
    await expect(page.getByRole("listitem")).toContainText("First message");
    await page.getByRole("textbox").fill("My unfinished draft");
    unavailable = true;
    await peer.getByRole("textbox").fill("Another message");
    await send.click();
    await expect(page.getByText("Loading messages…")).toBeVisible();
    const retry = page.getByRole("button", { name: "Retry loading messages" });
    await expect(retry).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("listitem")).toContainText("First message");
    unavailable = false;
    await retry.press("Enter");
    await expect(page.getByRole("listitem")).toContainText(["First message", "Another message"]);
    await expect(page.getByRole("textbox")).toHaveValue("My unfinished draft");
    await expect(retry).toHaveCount(0);
  } finally {
    await peer.close();
  }
});

test("two Guests exchange ordered messages in Text without using devices", async ({ page, browser, baseURL }, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    for (const guest of [page, peer]) {
      await guest.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          sessionStorage.setItem("media-requested", "yes");
          throw new DOMException("Permission denied", "NotAllowedError");
        };
      });
    }
    await meet(page, peer, baseURL!, "text");
    const box = page.getByRole("textbox");
    await expect(box).toBeEnabled();
    await box.fill("Hello!");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Hello!");
    await peer.getByRole("textbox").fill("Bom dia!");
    await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toContainText(["Hello!", "Bom dia!"]);
      await expect(guest.locator("time").last()).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
      await expect(guest.getByRole("textbox")).toHaveValue("");
      await expect(guest.getByRole("button", { name: /^(Show chat|Hide chat|Ocultar chat|Mostrar chat)$/ })).toHaveCount(0);
      expect(await guest.evaluate(() => sessionStorage.getItem("media-requested"))).toBeNull();
    }
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/text-${info.project.name}.png` });
      await peer.screenshot({ path: `${shots}/text-dark-${info.project.name}.png` });
    }
  } finally {
    await peer.close();
  }
});

test("keyboard and emoji composition preserve the draft until a valid send", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await meet(page, peer, baseURL!, "text");
    const box = page.getByRole("textbox");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await box.fill(" \n ");
    await expect(send).toBeDisabled();
    await box.fill("Hi!");
    await box.press("ArrowLeft");
    await page.getByRole("button", { name: "Add emoji" }).click();
    await page.getByRole("menuitem", { name: "👋" }).click();
    await expect(box).toHaveValue("Hi👋!");
    await expect(box).toBeFocused();
    await box.press("End");
    await box.press(isMobile ? "Enter" : "Shift+Enter");
    await box.pressSequentially("How are you?");
    await expect(box).toHaveValue("Hi👋!\nHow are you?");
    await expect(box).toHaveCSS("outline-style", "none");
    await expect(box).not.toHaveCSS("box-shadow", /[1-9]px/);
    if (isMobile) await sendAboveKeyboard(page, "text");
    else await box.press("Enter");
    await expect(peer.getByRole("listitem")).toContainText(/Hi👋!\nHow are you\?/);

    const full = "🌿".repeat(2_000);
    await box.fill(full + "!");
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("2,000");
    await expect(send).toBeDisabled();
    await expect(box).toHaveValue(full + "!");
    await box.press("Backspace");
    await expect(send).toBeEnabled();
    await send.click();
    await expect(peer.getByRole("listitem").last()).toContainText(full);
    await expect(box).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await peer.close();
  }
});

test("a pending send can fail and retry once without losing the next draft", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  const failure = Promise.withResolvers<void>();
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    let reject = true;
    socket.onMessage(async (packet) => {
      if (typeof packet === "string" && packet.includes('"chat:send"')) {
        if (reject) {
          reject = false;
          const ack = /^42(\d+)/.exec(packet)![1];
          await failure.promise;
          return socket.send(`43${ack}[{"ok":false,"reason":"unavailable"}]`);
        }
        // A transport may deliver an uncertain retry more than once.
        server.send(packet);
      }
      server.send(packet);
    });
  });
  try {
    await meet(page, peer, baseURL!, "text");
    const draft = page.getByRole("textbox");
    await draft.fill("Send this once");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Sending…")).toBeVisible();
    await draft.fill("Still editing");
    failure.resolve();
    await expect(page.getByText("Send failed")).toBeVisible();
    await expect(peer.getByRole("listitem")).toHaveCount(0);
    await page.getByRole("button", { name: "Retry send" }).click();
    await expect(page.getByText("Send failed")).toHaveCount(0);
    await expect(draft).toHaveValue("Still editing");
    await expect(peer.getByRole("listitem")).toContainText("Send this once");
    await peer.getByRole("textbox").fill("Received");
    await peer.getByRole("button", { name: "Enviar" }).click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toHaveCount(2);
      await expect(guest.getByRole("listitem")).toContainText(["Send this once", "Received"]);
    }
  } finally {
    failure.resolve();
    await peer.close();
  }
});

for (const mode of ["voice", "video"] as const) {
  callTest(`${mode} chat works during device setup, including on a landscape phone`, async ({
    page, browser, baseURL, isMobile,
  }, info) => {
    const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark", viewport: { width: 1280, height: 820 } });
    try {
      if (isMobile && mode === "video") await page.setViewportSize({ width: 844, height: 390 });
      for (const guest of [page, peer]) {
        await guest.addInitScript(() => {
          navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(() => {});
        });
      }
      await meet(page, peer, baseURL!, mode);
      const chat = page.getByRole("region", { name: "Chat" });
      const toggle = page.getByRole("button", { name: /^(Show|Hide) chat/ });
      await expect(toggle).toHaveAttribute("aria-expanded", String(!isMobile));
      await expect(peer.getByRole("textbox")).toBeEnabled();
      await peer.getByRole("textbox").fill("Tudo bem?");
      await peer.getByRole("button", { name: "Enviar", exact: true }).click();
      if (isMobile) {
        await expect(chat).toHaveCount(0);
        if (mode === "voice") {
          const phone = page.viewportSize()!;
          await page.setViewportSize({ width: 820, height: 800 });
          const input = chat.getByRole("textbox");
          await input.fill("Tablet draft");
          await page.setViewportSize({ width: 820, height: 420 });
          await expect(input).toBeFocused();
          await expect(input).toHaveValue("Tablet draft");
          await page.setViewportSize(phone);
        } else await toggle.tap();
      }
      await expect(chat.getByRole("listitem")).toContainText("Tudo bem?");
      await chat.getByRole("textbox").fill("Great!");
      if (isMobile) await sendAboveKeyboard(page, mode);
      else await chat.getByRole("button", { name: "Send", exact: true }).click();
      await expect(peer.getByRole("listitem")).toContainText(["Tudo bem?", "Great!"]);
      await expect(page.getByRole("button", { name: "Next", exact: true })).toBeInViewport();
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await page.screenshot({ path: `${shots}/${mode}-${info.project.name}.png` });
      await toggle.press("Enter");
      await expect(chat).toHaveCount(0);
      await expect(toggle).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Leave", exact: true })).toBeFocused();
      await expect(page.getByRole("textbox")).toHaveCount(0);
    } finally {
      await peer.close();
    }
  });
}

test("a delayed send and an unsent draft cannot cross Next into a fresh Conversation", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(45_000);
  const original = await browser.newPage({ reducedMotion: "reduce" });
  const next = await browser.newPage({ reducedMotion: "reduce" });
  const delayed = Promise.withResolvers<() => void>();
  const rejected = Promise.withResolvers<void>();
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    let blocked: string | undefined;
    socket.onMessage((packet) => {
      if (!blocked && typeof packet === "string" && packet.includes('"chat:send"')) {
        blocked = /^42(\d+)/.exec(packet)![1];
        delayed.resolve(() => server.send(packet));
      } else server.send(packet);
    });
    server.onMessage((packet) => {
      if (blocked && typeof packet === "string" && packet.startsWith(`43${blocked}[`) && packet.includes('"ok":false')) {
        rejected.resolve();
      }
      socket.send(packet);
    });
  });
  try {
    await meet(page, original, baseURL!, "text");
    const draft = page.getByRole("textbox");
    await draft.fill("For the first Guest");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByText("Sending…")).toBeVisible();
    await draft.fill("Unfinished");
    await enter(next, baseURL!, "pt-br", "ES", "FR", "text");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(next.getByRole("textbox")).toBeEnabled();
    await expect(draft).toHaveValue("");
    (await delayed.promise)();
    await rejected.promise;
    await draft.fill("New Conversation");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    for (const guest of [next, page]) {
      await expect(guest.getByRole("listitem")).toContainText("New Conversation");
      await expect(guest.getByRole("listitem")).toHaveCount(1);
    }
  } finally {
    await Promise.all([original.close(), next.close()]);
  }
});

callTest("the sender sees saved, delivered and read while the closed chat shows only a count", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  const peer = await browser.newPage({ colorScheme: "dark", reducedMotion: "reduce", viewport: { width: 1280, height: 820 } });
  const release = Promise.withResolvers<void>();
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    server.onMessage(async (packet) => {
      if (typeof packet === "string" && packet.includes('"chat:changed"')) await release.promise;
      socket.send(packet);
    });
  });
  try {
    await meet(page, peer, baseURL!, "voice");
    const toggle = page.getByRole("button", { name: /^(Show|Hide) chat/ });
    if (!isMobile) await toggle.press("Enter");
    await expect(toggle).toHaveAccessibleName("Show chat");
    const send = async (text: string) => {
      await peer.getByRole("textbox").fill(text);
      await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    };
    await send("Bom dia!");
    await expect(peer.getByRole("img", { name: "Mensagem salva" })).toBeVisible();
    release.resolve();
    await expect(peer.getByRole("img", { name: "Mensagem entregue" })).toBeVisible();
    await expect(toggle).toHaveAccessibleName("Show chat, 1 unread message");
    await send("Tudo bem?");
    await expect(toggle).toHaveAccessibleName("Show chat, 2 unread messages");
    await expect(toggle).toHaveText("2");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText("Tudo bem?")).not.toBeInViewport();
    await expect(peer.getByRole("img", { name: "Mensagem entregue" })).toHaveCount(2);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    await expect(toggle).toBeInViewport({ ratio: 0.99 });
    if (shots) await page.screenshot({ animations: "disabled", path: `${shots}/unread-${info.project.name}.png` });
    if (isMobile) await toggle.tap();
    else await toggle.press("Enter");
    await expect(page.getByRole("listitem")).toContainText(["Bom dia!", "Tudo bem?"]);
    await expect(peer.getByRole("img", { name: "Mensagem lida" })).toHaveCount(2);
    if (shots) await peer.screenshot({ path: `${shots}/read-${info.project.name}.png` });
    await toggle.click();
    await expect(toggle).toHaveAccessibleName("Show chat");
    await send("Olá!");
    await expect(toggle).toHaveAccessibleName("Show chat, 1 unread message");
    await toggle.click();
    await expect(peer.getByRole("img", { name: "Mensagem lida" })).toHaveCount(3);
  } finally {
    release.resolve();
    await peer.close();
  }
});

test("a message hidden behind the exit dialog stays unread until it is dismissed", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await meet(page, peer, baseURL!, "text");
    await page.getByRole("region", { name: "Conversation", exact: true }).getByRole("button", { name: "ollu.tv" }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await peer.getByRole("textbox").fill("Still here?");
    await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(peer.getByRole("img", { name: "Mensagem entregue" })).toBeVisible();
    await page.getByRole("button", { name: "Stay", exact: true }).click();
    await expect(page.getByRole("listitem")).toContainText("Still here?");
    await expect(peer.getByRole("img", { name: "Mensagem lida" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("a read receipt lost during interruption is sent again after recovering control", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  let interrupted = false;
  await page.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((packet) => {
      if (!interrupted && typeof packet === "string" && packet.includes('"chat:receipt"') &&
        packet.includes('"receipt":"read"')) {
        interrupted = true;
        void server.close();
        void socket.close();
      } else server.send(packet);
    });
  });
  try {
    await meet(page, peer, baseURL!, "text");
    await peer.getByRole("textbox").fill("Read after recovery");
    await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("listitem")).toContainText("Read after recovery");
    await expect(peer.getByRole("img", { name: "Mensagem lida" })).toBeVisible();
  } finally {
    await peer.close();
  }
});
