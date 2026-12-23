import { expect, type Page } from "@playwright/test";
import type { Mode } from "@ollu/contracts";

type Locale = "en" | "pt-br";

export async function visit(page: Page, baseURL: string, origin: string, target: string, locale: Locale = "en", mode: Mode = "text") {
  await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL }]);
  await page.addInitScript(({ room, mode }) => {
    // FingerprintJS opens same-origin frames on Search. Seeding them would overwrite later choices.
    if (window !== window.top) return;
    localStorage.setItem("ollu.country-room", room);
    localStorage.setItem("ollu.mode", mode);
  }, { room: target, mode });
  await page.goto(new URL("/" + locale, baseURL).href);
  await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online");
  await expect(page.getByRole("application")).toHaveAttribute("aria-busy", "false", { timeout: 15_000 });
}

export async function start(page: Page) {
  await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Continue|Continuar/ }).click();
}

export async function enter(page: Page, baseURL: string, locale: Locale, origin: string, target: string, mode: Mode) {
  await visit(page, baseURL, origin, target, locale, mode);
  await start(page);
}

export async function holdAcknowledgments(peer: Page) {
  const replies: (() => void)[] = [];
  await peer.routeWebSocket((url) => url.pathname === "/socket.io/", (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      if (typeof message === "string" && message.includes('"action":"acknowledge"')) {
        replies.push(() => server.send(message));
      } else server.send(message);
    });
  });
  return replies;
}
