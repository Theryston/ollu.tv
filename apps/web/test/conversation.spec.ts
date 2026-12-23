import { expect, test, type Page } from "@playwright/test";

async function openDemo(page: Page, locale: "en" | "pt-br") {
  const response = await page.goto(`/${locale}/preview/video`);
  if (process.env.PLAYWRIGHT_BASE_URL) {
    const missing = response?.status() === 404 || await page.getByRole("heading", { name: "404" }).isVisible();
    test.skip(missing, "Demos are development-only.");
  }
  await expect(page.getByText("Lisboa, Portugal", { exact: true })).toBeVisible();
}

test("the three Portuguese previews share a read-only chat without joining the queue or opening devices", async ({ page }) => {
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
    const preview = page.getByRole("region", { name: "Prévia" });
    await expect(preview).toHaveCSS("clip-path", "none");
    expect(await preview.evaluate((room) => room.getAnimations({ subtree: true }).length)).toBe(0);
    await expect(chat.getByPlaceholder("Digite uma mensagem…")).toBeDisabled();
    await expect(chat.getByRole("button", { name: "Enviar" })).toBeDisabled();
    await expect(chat.getByRole("button", { name: "Enviar" })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "Próximo" })).toBeInViewport();
    await expect(page.getByRole("button", { name: "Sair", exact: true })).toBeInViewport();
    if (mode !== "video") await expect(camera).toHaveCount(0);
    if (mode === "text") await expect(microphone).toHaveCount(0);
    else await expect(microphone).toBeDisabled();
    expect(await preview.evaluate((room) => room.scrollWidth <= room.clientWidth)).toBe(true);
  }
  expect(activity).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem("media-requested"))).toBeNull();
});

test("the video preview expands, restores chat and replays the globe transition before leaving", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await openDemo(page, "en");
  const preview = page.getByRole("region", { name: "Preview" });
  const chat = page.getByRole("region", { name: "Chat" });
  await expect(preview).toHaveCSS("clip-path", "none");
  await expect(page.locator("body")).toHaveCSS("color-scheme", "light");
  await expect(page.getByRole("button", { name: "View globe" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Theme" })).toBeInViewport();
  await chat.getByRole("button", { name: "Hide chat" }).click();
  await expect(chat).toHaveCount(0);
  const show = page.getByRole("button", { name: "Show chat" });
  await expect(show).toBeFocused();
  await show.press("Enter");
  await expect(chat.getByPlaceholder("Type a message…")).toBeInViewport();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(preview).not.toHaveCSS("clip-path", "none");
  await expect(preview).toHaveCSS("clip-path", "none");
  await page.getByRole("button", { name: "Leave", exact: true }).click();
  await expect(page).toHaveURL(/\/en$/);
});
