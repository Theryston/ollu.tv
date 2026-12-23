import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page, locale: "en" | "pt-br") {
  const response = await page.goto(`/${locale}/preview/video`, { waitUntil: "domcontentloaded" });
  if (process.env.PLAYWRIGHT_BASE_URL) {
    const missing = response?.status() === 404 || await page.getByRole("heading", { name: "404" }).isVisible();
    test.skip(missing, "Demos are development-only.");
  }
  await expect(page.getByText("Lisboa, Portugal", { exact: true })).toBeVisible();
}

test("the three Portuguese previews share a read-only chat without joining the queue or opening devices", async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  const activity: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (/^\/(guest|presence|country-room|socket\.io)\//.test(pathname)) activity.push(pathname);
  });
  page.on("websocket", (socket) => {
    if (new URL(socket.url()).pathname.includes("/socket.io")) activity.push(socket.url());
  });
  await page.addInitScript(() => {
    if (!navigator.mediaDevices) return;
    navigator.mediaDevices.getUserMedia = async () => {
      sessionStorage.setItem("media-requested", "yes");
      throw new DOMException("Permission denied", "NotAllowedError");
    };
  });
  await openDemo(page, "pt-br");
  const modes = page.getByRole("navigation", { name: "Modo de conversa" });
  const chat = page.getByRole("region", { name: "Chat" });
  const camera = page.getByRole("img", { name: "Exemplo de vídeo da outra pessoa" });
  const microphone = page.getByRole("button", { name: "Silenciar microfone" });
  await expect(page.locator("body")).toHaveCSS("color-scheme", "dark");
  await expect(camera).toBeInViewport();
  await expect.poll(() => camera.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  for (const [mode, name] of [["video", "Vídeo"], ["voice", "Voz"], ["text", "Texto"]] as const) {
    const link = modes.getByRole("link", { name });
    if (mode !== "video") await link.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/pt-br/preview/${mode}$`));
    await expect(link).toHaveAttribute("aria-current", "page");
    const preview = page.getByRole("region", { name: "Conversa", exact: true });
    await expect(preview).toHaveCSS("clip-path", "none");
    expect(await preview.evaluate((room) => room.getAnimations({ subtree: true }).length)).toBe(0);
    if (mode !== "text" && isMobile) {
      await expect(chat).toHaveCount(0);
      await preview.getByRole("button", { name: "Mostrar chat" }).tap();
    }
    await expect(preview.getByRole("button", { name: "Ocultar chat" })).toHaveCount(mode === "text" ? 0 : 1);
    await expect(chat.getByRole("button", { name: "Ocultar chat" })).toHaveCount(0);
    await expect(chat.getByRole("button", { name: "Anexar foto ou vídeo" })).toBeDisabled();
    await expect(chat.getByPlaceholder("Digite uma mensagem…")).toBeDisabled();
    await expect(chat.getByRole("button", { name: "Enviar" })).toBeDisabled();
    await expect(chat.getByRole("button", { name: "Enviar" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Próximo" })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeInViewport();
    if (mode !== "video") await expect(camera).toHaveCount(0);
    if (mode === "text") await expect(microphone).toHaveCount(0);
    else await expect(microphone).toBeDisabled();
    expect(await preview.evaluate((room) => room.scrollWidth <= room.clientWidth)).toBe(true);
    const logo = preview.getByRole("button", { name: "ollu.tv", exact: true });
    await logo.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Sair da conversa?" });
    await expect(dialog.getByRole("button", { name: "Continuar aqui" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(logo).toBeFocused();
  }
  expect(activity).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem("media-requested"))).toBeNull();
});

test("a late globe cannot replay the entrance after the visitor skipped motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const texture = Promise.withResolvers<void>();
  await page.route("**/maps/earth.png", async (route) => {
    await texture.promise;
    await route.continue();
  });
  await openDemo(page, "en");
  const room = page.getByRole("region", { name: "Conversation", exact: true });
  await expect(room.getByRole("heading", { name: "Match found" })).toBeFocused();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(room).toHaveCSS("clip-path", "none");
  texture.resolve();
  await expect(page.locator("figure [role=application]")).toHaveAttribute("aria-busy", "false");
  expect(await room.evaluate((element) => element.getAnimations().length)).toBe(0);
});

test("the video preview animates the chat, replays the globe transition and confirms leaving", async ({ page, isMobile }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await openDemo(page, "en");
  const preview = page.getByRole("region", { name: "Conversation", exact: true });
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(preview).toHaveCSS("clip-path", "none");
  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");
  await expect(page.getByRole("button", { name: "View globe" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Theme" })).toBeInViewport();
  const toggle = preview.getByRole("button", { name: /^(Show|Hide) chat$/ });
  await expect(toggle).toHaveAttribute("aria-expanded", String(!isMobile));
  await preview.evaluate((room) => {
    room.addEventListener("transitionend", (event) => {
      if (event instanceof TransitionEvent && event.propertyName.startsWith("grid-template-")) {
        room.dataset.transitions = String(Number(room.dataset.transitions ?? 0) + 1);
      }
    });
  });
  for (const [step, open] of [isMobile, !isMobile].entries()) {
    await toggle.press("Enter");
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", String(open));
    await expect(preview).toHaveAttribute("data-transitions", String(step + 1));
    if (open) await expect(chat.getByPlaceholder("Type a message…")).toBeInViewport({ ratio: 1 });
    else await expect(chat).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(preview).not.toHaveCSS("clip-path", "none");
  await expect(preview).toHaveCSS("clip-path", "none");
  await preview.getByRole("button", { name: "ollu.tv", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Leave this conversation?" });
  await dialog.getByRole("button", { name: "Leave conversation" }).click();
  await expect(page).toHaveURL(/\/en$/);
});
