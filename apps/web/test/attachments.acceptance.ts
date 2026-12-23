import { callTest } from "./call-test";
import { execFileSync } from "node:child_process";
import { truncateSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { enter } from "./match-helpers";

async function meet(page: Page, peer: Page, baseURL: string) {
  await Promise.all([
    enter(page, baseURL, "en", "NL", "BE", "text"),
    enter(peer, baseURL, "pt-br", "BE", "NL", "text"),
  ]);
  for (const guest of [page, peer]) await expect(guest.getByRole("textbox")).toBeEnabled();
}

async function photo(page: Page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 240;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#ddd8ed";
    pen.fillRect(0, 0, 320, 240);
    pen.fillStyle = "#f69e70";
    pen.beginPath();
    pen.arc(224, 100, 60, 0, 2 * Math.PI);
    pen.fill();
    pen.fillStyle = "#3f6212";
    pen.beginPath();
    pen.ellipse(96, 240, 300, 112, 0, 0, 2 * Math.PI);
    pen.fill();
    return canvas.toDataURL().split(",")[1]!;
  });
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

test("a Guest can remove a draft photo and both Guests see the shared photo in chat", async ({
  page, browser, baseURL,
}, info) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark", viewport: page.viewportSize() });
  try {
    await meet(page, peer, baseURL!);
    const file = await photo(page);
    const attach = page.getByRole("button", { name: /Attach a photo/ });
    const preview = page.getByRole("img", { name: "Photo preview" });
    const send = page.getByRole("button", { name: "Send", exact: true });
    await expect(attach).toBeEnabled();
    const [picker] = await Promise.all([page.waitForEvent("filechooser"), attach.press("Enter")]);
    expect(picker.isMultiple()).toBe(false);
    await picker.setFiles(file);
    await expect(preview).toBeVisible();
    await page.getByRole("button", { name: "Remove photo" }).click();
    await expect(preview).toHaveCount(0);
    await expect(send).toBeDisabled();
    await expect(peer.getByRole("listitem")).toHaveCount(0);
    await page.locator('input[type="file"]').setInputFiles(file);
    await expect(preview).toBeVisible();
    await page.getByRole("textbox").fill("Sunrise");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ animations: "disabled", path: `${shots}/preview-${info.project.name}.png` });
    await send.click();
    await expect(preview).toHaveCount(0);
    for (const [guest, name] of [[page, "Photo"], [peer, "Foto"]] as const) {
      const message = guest.getByRole("listitem");
      await expect(message).toContainText("Sunrise");
      const image = message.getByRole("img", { name, exact: true });
      await expect(image).toHaveJSProperty("naturalWidth", 320);
      await expect(image).toBeInViewport();
      await expect(message.getByRole("button")).toHaveCount(0);
      await image.click();
      await expect(guest.getByRole("dialog")).toHaveCount(0);
      expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    if (shots) await peer.screenshot({ path: `${shots}/inline-photo-${info.project.name}.png` });
  } finally {
    await peer.close();
  }
});

test("browser images are rasterized locally and QuickTime files work without a MIME hint", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  try {
    await meet(page, peer, baseURL!);
    const file = page.locator('input[type="file"]');
    const send = page.getByRole("button", { name: "Send", exact: true });
    await file.setInputFiles({
      name: "drawing.svg", mimeType: "image/svg+xml",
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="85" height="70"><circle cx="30" cy="30" r="24"/></svg>'),
    });
    await expect(page.getByRole("img", { name: "Photo preview" })).toHaveJSProperty("naturalWidth", 85);
    await send.click();
    const photo = peer.getByRole("listitem").getByRole("img", { name: "Foto", exact: true });
    await expect(photo).toHaveJSProperty("naturalWidth", 85);
    expect(await photo.evaluate(async (image: HTMLImageElement) => (await fetch(image.src)).headers.get("content-type"))).toBe("image/png");

    const clip = execFileSync("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=144x96:rate=10", "-t", "1",
      "-c:v", "libx264", "-threads", "1", "-movflags", "frag_keyframe+empty_moov", "-f", "mov", "pipe:1",
    ]);
    await file.setInputFiles({ name: "clip", mimeType: "application/octet-stream", buffer: clip });
    await expect(page.getByLabel("Video preview")).toHaveJSProperty("videoWidth", 144);
    await send.click();
    const player = peer.getByRole("listitem").locator("video");
    await expect(player).toHaveJSProperty("videoWidth", 144, { timeout: 15_000 });
    await peer.getByRole("button", { name: "Reproduzir vídeo" }).click();
    await expect.poll(() => player.evaluate((node: HTMLVideoElement) => node.currentTime)).toBeGreaterThan(0.1);

    // Even without a MIME hint or a local decoder, a transport stream can
    // be sent for conversion and played in the recipient's timeline.
    const transport = execFileSync("ffmpeg", [
      "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=160x96:rate=25", "-t", "1",
      "-c:v", "mpeg2video", "-threads", "1", "-f", "mpegts", "pipe:1",
    ]);
    await file.setInputFiles({ name: "capture", mimeType: "application/octet-stream", buffer: transport });
    await send.click();
    await expect(player.nth(1)).toHaveJSProperty("videoWidth", 160, { timeout: 15_000 });
  } finally {
    await peer.close();
  }
});

test("invalid photos keep the draft and a 10 MB photo can retry both upload and inline download", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  const fail = Promise.withResolvers<void>();
  try {
    await page.route("**/chat/attachments", async (route) => {
      await fail.promise;
      await route.abort();
    }, { times: 1 });
    await meet(page, peer, baseURL!);
    const photoFile = await photo(page);
    const file = page.locator('input[type="file"]');
    const box = page.getByRole("textbox");
    await box.fill("Keep my caption");
    await file.setInputFiles({ ...photoFile, buffer: Buffer.from("not a photo") });
    await expect(page.getByText(/Choose a different photo or video/)).toBeVisible();
    const exact = Buffer.alloc(10 * 1024 * 1024);
    photoFile.buffer.copy(exact);
    await file.setInputFiles({ ...photoFile, buffer: Buffer.concat([exact, Buffer.from([0])]) });
    await expect(page.getByText(/up to 10 MB/)).toBeVisible();
    await expect(box).toHaveValue("Keep my caption");
    await file.setInputFiles({ ...photoFile, buffer: exact });
    await expect(page.getByRole("img", { name: "Photo preview" })).toHaveJSProperty("naturalWidth", 320);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("progressbar")).toBeVisible();
    await expect(peer.getByRole("listitem")).toHaveCount(0);
    fail.resolve();
    await expect(page.getByText("Send failed")).toBeVisible();
    await peer.route("**/chat/attachments/open", route => route.abort());
    await page.getByRole("button", { name: "Retry send" }).click();
    const received = peer.getByRole("listitem");
    await expect(received.getByRole("alert")).toContainText("Não foi possível carregar esta foto", { timeout: 15_000 });
    await expect(received).toContainText("Keep my caption");
    await expect(peer.getByRole("dialog")).toHaveCount(0);
    await peer.unroute("**/chat/attachments/open");
    await received.getByRole("button", { name: "Tentar novamente" }).press("Enter");
    for (const [guest, name] of [[page, "Photo"], [peer, "Foto"]] as const) {
      const message = guest.getByRole("listitem");
      await expect(message).toHaveCount(1);
      await expect(message).toContainText("Keep my caption");
      await expect(message.getByRole("img", { name, exact: true })).toHaveJSProperty("naturalWidth", 320, { timeout: 15_000 });
      await expect(message.getByRole("alert")).toHaveCount(0);
    }
  } finally {
    fail.resolve();
    await peer.close();
  }
});

function video(path: string, seconds: number) {
  execFileSync("ffmpeg", [
    "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=240x136:rate=10", "-t", String(seconds),
    "-c:v", "libvpx", "-threads", "1", "-deadline", "realtime", "-y", path,
  ]);
  return path;
}

async function fullscreenRoundTrip(frame: Locator, english: boolean, leave: "button" | "escape" | "browser", screenshot?: string) {
  const page = frame.page();
  const enter = page.getByRole("button", { name: english ? "Enter fullscreen" : "Entrar em tela cheia", exact: true });
  const exit = page.getByRole("button", { name: english ? "Exit fullscreen" : "Sair da tela cheia", exact: true });
  const original = await frame.evaluateHandle(node => node);
  const width = await frame.evaluate(node => node.clientWidth);
  await expect(enter).toBeInViewport({ ratio: 1 });
  await enter.click();
  await expect(exit).toBeInViewport({ ratio: 1 });
  await expect.poll(() => frame.evaluate(node => node.clientWidth / innerWidth)).toBeGreaterThan(0.95);
  await expect(frame).toHaveJSProperty("controls", false);
  if (screenshot) await page.screenshot({ path: screenshot, animations: "disabled" });
  if (leave === "browser") {
    await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
    await page.evaluate(() => document.exitFullscreen());
  } else if (leave === "escape") await page.keyboard.press("Escape");
  else await exit.click();
  await expect(enter).toBeInViewport({ ratio: 1 });
  await expect(frame).toHaveJSProperty("clientWidth", width);
  expect(await frame.evaluate((node, before) => node === before, original)).toBe(true);
  await original.dispose();
}

test("a Guest can remove, retry and replay a video without sharing it with the next partner", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark", viewport: page.viewportSize() });
  const interrupted = Promise.withResolvers<void>();
  await page.emulateMedia({ reducedMotion: "reduce" });
  try {
    await page.route("**/chat/attachments", async (route) => {
      await interrupted.promise;
      await route.abort();
    }, { times: 1 });
    await meet(page, peer, baseURL!);
    const file = video(info.outputPath("clip.webm"), 2);
    const picker = page.locator('input[type="file"]');
    const preview = page.getByLabel("Video preview");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await picker.setInputFiles(file);
    await expect(preview).toHaveJSProperty("videoWidth", 240);
    await page.getByRole("button", { name: "Remove video" }).press("Enter");
    await expect(preview).toHaveCount(0);
    await expect(send).toBeDisabled();
    await picker.setInputFiles(file);
    await page.getByRole("textbox").fill("Test pattern");
    await expect(send).toBeEnabled();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/video-preview-${info.project.name}.png` });
    await send.click();
    await expect(page.getByRole("progressbar", { name: "Video" })).toBeVisible();
    interrupted.resolve();
    await page.getByRole("button", { name: "Retry send" }).click();
    for (const person of [page, peer]) {
      const message = person.getByRole("listitem");
      const player = message.locator("video");
      await expect(player).toHaveJSProperty("videoWidth", 240, { timeout: 15_000 });
      await expect(player).toBeInViewport();
      await expect(player).toHaveJSProperty("controls", false);
      await expect(player).toHaveJSProperty("playsInline", true);
      await expect(message).toHaveCount(1);
      await expect(message).toContainText("Test pattern");
      await expect(message.getByRole("button", { name: person === page ? "Play video" : "Reproduzir vídeo" })).toBeVisible();
      await expect(message.getByRole("slider")).toBeVisible();
      await expect(person.getByRole("dialog")).toHaveCount(0);
      expect(await person.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const player = peer.getByRole("listitem").locator("video");
    const mute = peer.getByRole("button", { name: "Silenciar vídeo" });
    await mute.click();
    await peer.getByRole("slider").press("ArrowRight");
    await expect(player).toHaveJSProperty("currentTime", 0.1);
    await fullscreenRoundTrip(player, false, "button", shots && `${shots}/inline-fullscreen-${info.project.name}.png`);
    await expect(peer.getByRole("dialog")).toHaveCount(0);
    await expect(player).toHaveJSProperty("currentTime", 0.1);
    await expect(player).toHaveJSProperty("paused", true);
    await expect(player).toHaveJSProperty("muted", true);
    await peer.getByRole("slider").press("Home");
    await peer.getByRole("button", { name: "Ativar som do vídeo" }).click();
    await expect(player).toHaveJSProperty("muted", false);
    for (let attempt = 0; attempt < 2; attempt++) {
      await peer.getByRole("button", { name: "Reproduzir vídeo" }).press("Space");
      await expect(player).toHaveJSProperty("paused", false);
      await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.1);
      if (!attempt) await expect(player).toHaveJSProperty("ended", true);
    }
    if (shots) await peer.screenshot({ path: `${shots}/inline-video-${info.project.name}.png` });
    await peer.getByRole("button", { name: "Entrar em tela cheia" }).click();
    await page.getByRole("textbox").fill("Behind the player");
    await send.click();
    const covered = page.getByRole("listitem").filter({ hasText: "Behind the player" });
    await expect(covered.getByRole("img", { name: "Message delivered" })).toBeVisible();
    await peer.getByRole("button", { name: "Sair da tela cheia" }).click();
    await expect(covered.getByRole("img", { name: "Message read" })).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    for (const person of [page, peer]) await expect(person.getByRole("listitem").locator("video")).toHaveCount(0);
    const next = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
    try {
      await enter(next, baseURL!, "en", "BE", "NL", "text");
      for (const person of [page, next]) {
        await expect(person.getByRole("textbox")).toBeEnabled({ timeout: 15_000 });
        await expect(person.getByRole("listitem")).toHaveCount(0);
      }
    } finally {
      await next.close();
    }
  } finally {
    interrupted.resolve();
    await peer.close();
  }
});

test("video validation identifies the failed limit and preserves the draft", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  try {
    await meet(page, peer, baseURL!);
    const file = page.locator('input[type="file"]');
    const box = page.getByRole("textbox");
    await box.fill("Keep my caption");
    await file.setInputFiles({ name: "broken.webm", mimeType: "video/webm", buffer: Buffer.from("bad data") });
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("Choose a different photo or video");
    const large = video(info.outputPath("large.webm"), 1);
    truncateSync(large, 100 * 1024 * 1024 + 1);
    await file.setInputFiles(large);
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("100 MB");
    await file.setInputFiles(video(info.outputPath("long.webm"), 120.1));
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("two minutes");
    await expect(box).toHaveValue("Keep my caption");
    await file.setInputFiles(video(info.outputPath("exact.webm"), 120));
    await expect(page.getByLabel("Video preview")).toHaveJSProperty("duration", 120);
    // The server can determine a different duration after decoding the full file.
    await page.route("**/chat/attachments", (route) => route.fulfill({ status: 422 }), { times: 1 });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("two minutes");
    await expect(box).toHaveValue("Keep my caption");
    await expect(peer.getByRole("listitem")).toHaveCount(0);
  } finally {
    await peer.close();
  }
});

test("view-once selection survives a retry and resets on the next attachment", async ({
  page, browser, baseURL,
}, info) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark", viewport: page.viewportSize() });
  try {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await meet(page, peer, baseURL!);
    const file = await photo(page);
    const picker = page.locator('input[type="file"]');
    const once = page.getByRole("checkbox", { name: "View once" });
    await picker.setInputFiles(file);
    await expect(once).not.toBeChecked();
    await once.press("Space");
    await expect(once).toBeChecked();
    await expect(page.getByText(/authorized administrator/)).toHaveCount(0);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/once-preview-${info.project.name}.png` });
    await page.route("**/chat/attachments", (route) => route.abort(), { times: 1 });
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await page.getByRole("button", { name: "Retry send" }).click();
    await expect(page.getByRole("listitem")).toContainText("View once");
    await expect(page.getByRole("listitem").getByRole("button")).toHaveCount(0);
    await expect(peer.getByRole("button", { name: "Abrir foto uma vez" })).toBeVisible();
    await picker.setInputFiles(file);
    await expect(once).not.toBeChecked();
    for (const person of [page, peer]) {
      expect(await person.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  } finally {
    await peer.close();
  }
});

async function expectBlurredPreview(open: Locator) {
  const preview = open.locator('span[aria-hidden="true"][style*="data:image/webp;base64,"]');
  await expect(preview).toBeInViewport();
  await expect(preview).toHaveCSS("filter", /blur\([1-9][\d.]*px\)/);
  const size = await preview.evaluate(async element => {
    const image = new Image();
    image.src = getComputedStyle(element).backgroundImage.match(/data:image\/webp;base64,[\w+/=]+/)![0];
    await image.decode();
    return [image.naturalWidth, image.naturalHeight];
  });
  expect(size).toEqual([4, 4]);
}

async function expectProtectedFrame(frame: Locator) {
  await expect(frame).toHaveJSProperty("draggable", false);
  await expect(frame).toHaveCSS("pointer-events", "none");
  const allowed = await frame.evaluate(element => {
    const options = { bubbles: true, cancelable: true };
    const events = [
      new MouseEvent("contextmenu", options),
      new DragEvent("dragstart", options),
      new ClipboardEvent("copy", options),
      new KeyboardEvent("keydown", { ...options, key: "s", ctrlKey: true }),
      new KeyboardEvent("keydown", { ...options, key: "s", metaKey: true }),
    ];
    return events.filter(event => element.dispatchEvent(event)).map(event => event.type);
  });
  expect(allowed).toEqual([]);
}

async function confirmClose(page: Page, name: string) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name, exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

for (const kind of ["photo", "video"] as const) {
  test(`a view-once ${kind} allows retries before display and requires confirmation to close afterward`, async ({
    page, browser, baseURL, isMobile,
  }, info) => {
    test.setTimeout(60_000);
    const peer = await browser.newPage({
      reducedMotion: "reduce", colorScheme: "dark", viewport: page.viewportSize(), isMobile, hasTouch: isMobile,
    });
    try {
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
      await meet(page, peer, baseURL!);
      const clip = kind === "video";
      // Reverse the direction on mobile to cover both languages for each kind.
      const [sender, recipient] = clip === isMobile ? [page, peer] : [peer, page];
      const english = recipient === page;
      const labels = english ? {
        open: clip ? "Open video once" : "Open photo once",
        close: clip ? "Close video" : "Close photo",
        opened: clip ? "Video · Opened" : "Photo · Opened",
      } : {
        open: clip ? "Abrir vídeo uma vez" : "Abrir foto uma vez",
        close: clip ? "Fechar vídeo" : "Fechar foto",
        opened: clip ? "Vídeo · Já aberto" : "Foto · Já aberta",
      };
      const file = clip ? video(info.outputPath("once.webm"), 5) : await photo(sender);
      await sender.locator('input[type="file"]').setInputFiles(file);
      const once = sender.getByRole("checkbox", { name: english ? "Visualização única" : "View once" });
      await expect(once).not.toBeChecked();
      await once.click();
      await expect(sender.getByText(/administrador autorizado|authorized administrator/)).toHaveCount(0);
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await sender.screenshot({ path: `${shots}/once-${kind}-preview-${info.project.name}.png` });
      const requests: string[] = [];
      for (const guest of [sender, recipient]) {
        guest.on("request", request => {
          if (request.method() === "POST" && /\/chat\/attachments\/(reserve|open)$/.test(request.url())) {
            requests.push(request.url());
          }
        });
      }
      await sender.getByRole("button", { name: english ? "Enviar" : "Send", exact: true }).click();
      const open = recipient.getByRole("button", { name: labels.open, exact: true });
      await expect(open).toBeVisible();
      await expect(sender.getByRole("listitem").getByRole("button")).toHaveCount(0);
      await expect(recipient.getByRole("listitem").locator("img,video")).toHaveCount(0);
      await recipient.bringToFront();
      await expect(sender.getByRole("img", { name: english ? "Mensagem lida" : "Message read" })).toBeVisible();
      await expectBlurredPreview(open);
      if (shots) await recipient.screenshot({ path: `${shots}/once-${kind}-blurred-${info.project.name}.png` });
      expect(requests).toHaveLength(0);

      // Keep the real server reservation, response size and MIME type. Only decoding fails.
      await recipient.route("**/chat/attachments/open", async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.fulfill({ response, body: Buffer.alloc((await response.body()).length) });
      }, { times: 2 });
      await open.press("Enter");
      const viewer = recipient.getByRole("dialog");
      const retry = viewer.getByRole("button", { name: english ? "Try again" : "Tentar novamente" });
      await expect(retry).toBeVisible();
      await recipient.keyboard.press("Escape");
      await expect(viewer).toHaveCount(0);
      await expect(open).toBeFocused();
      await open.press("Enter");
      await retry.click({ timeout: 5_000 });
      const frame = viewer.locator(clip ? "video" : "img");
      await expect(frame).toBeVisible();
      await expect(frame).toHaveJSProperty(clip ? "videoWidth" : "naturalWidth", clip ? 240 : 320);
      await expectProtectedFrame(frame);
      const src = await frame.getAttribute("src");
      const beforeClose = requests.length;
      expect(beforeClose).toBeGreaterThan(0);
      if (clip) {
        await expect(frame).toHaveJSProperty("controls", false);
        await expect(frame).toHaveAttribute("controlsList", /\bnodownload\b/);
        await expect(frame).toHaveJSProperty("disablePictureInPicture", true);
        await expect(frame).toHaveJSProperty("disableRemotePlayback", true);
        await viewer.getByRole("slider").press("ArrowRight");
        await expect(frame).toHaveJSProperty("currentTime", 0.1);
        await fullscreenRoundTrip(frame, english, "button", shots && `${shots}/once-fullscreen-${info.project.name}.png`);
        await fullscreenRoundTrip(frame, english, "browser");
        await expect(frame).toHaveJSProperty("currentTime", 0.1);
        await expect(frame).toHaveAttribute("src", src!);
        // With no native fullscreen, Escape must return to the open viewer.
        await recipient.evaluate(() => {
          Object.defineProperty(Element.prototype, "requestFullscreen", { configurable: true, value: undefined });
        });
        const play = viewer.getByRole("button", { name: english ? "Play video" : "Reproduzir vídeo" });
        if (isMobile) await play.tap();
        else await play.press("Enter");
        await expect.poll(() => frame.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.2);
        await fullscreenRoundTrip(frame, english, "escape");
        await expect(frame).toHaveJSProperty("paused", false);
        await expect(frame).toHaveAttribute("src", src!);
        await expectProtectedFrame(frame);
        expect(requests).toHaveLength(beforeClose);
      }
      if (shots) await recipient.screenshot({ path: `${shots}/once-${kind}-viewer-${info.project.name}.png` });
      const keep = recipient.getByRole("button", { name: english ? "Keep viewing" : "Continuar vendo" });
      const confirmation = recipient.getByRole("dialog").filter({ has: keep });
      await recipient.keyboard.press("Escape");
      await expect(confirmation).toContainText(english ? /open.*again/i : /abrir.*(novo|novamente)/i);
      if (shots) await recipient.screenshot({ path: `${shots}/once-${kind}-confirm-${info.project.name}.png` });
      await keep.click();
      await expect(frame).toBeVisible();
      await expect(frame).toHaveAttribute("src", src!);
      if (clip) await expect(frame).toHaveJSProperty("paused", true);
      await viewer.getByRole("button", { name: english ? "Close" : "Fechar", exact: true }).click();
      await expect(keep).toBeFocused();
      await recipient.keyboard.press("Escape");
      await expect(frame).toBeVisible();
      await expect(frame).toHaveAttribute("src", src!);
      if (isMobile) await recipient.touchscreen.tap(5, 5);
      else await recipient.mouse.click(5, 5);
      await expect(confirmation).toBeVisible();
      await confirmClose(recipient, labels.close);
      expect(requests).toHaveLength(beforeClose);
      await expect(open).toHaveCount(0);
      await expect(recipient.getByText(labels.opened)).toBeFocused();
      await expect(sender.getByRole("listitem").getByRole("button")).toHaveCount(0);
    } finally {
      await peer.close();
    }
  });
}

test("closing a view-once photo while loading permits retry, then Next removes it", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  const delayed = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  try {
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
    await meet(page, peer, baseURL!);
    await page.locator('input[type="file"]').setInputFiles(await photo(page));
    await page.getByRole("checkbox", { name: "View once" }).click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const open = peer.getByRole("button", { name: "Abrir foto uma vez" });
    await peer.route("**/chat/attachments/open", async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      started.resolve();
      await delayed.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    await open.click();
    await started.promise;
    const viewer = peer.getByRole("dialog");
    await expect(viewer.getByRole("status")).toBeVisible();
    await peer.keyboard.press("Escape");
    await expect(viewer).toHaveCount(0);
    await expect(open).toBeFocused();
    await open.press("Enter");
    await expect(viewer.getByRole("img")).toBeVisible();
    delayed.resolve();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(viewer).toHaveCount(0);
    await expect(open).toHaveCount(0);
  } finally {
    delayed.resolve();
    await peer.close();
  }
});

test("closing after the API authorizes a first frame but before display permits one retry", async ({
  page, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  const authorized = Promise.withResolvers<void>();
  const pending = Promise.withResolvers<void>();
  try {
    await meet(page, peer, baseURL!);
    await page.locator('input[type="file"]').setInputFiles(await photo(page));
    await page.getByRole("checkbox", { name: "View once" }).click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const open = peer.getByRole("button", { name: "Abrir foto uma vez" });
    await peer.route("**/chat/attachments/finish", async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      authorized.resolve();
      await pending.promise;
      await route.fulfill({ response });
    }, { times: 1 });
    await open.click();
    await authorized.promise;
    const viewer = peer.getByRole("dialog");
    await expect(viewer.locator("img")).toBeHidden();
    const released = peer.waitForResponse(response => response.url().endsWith("/chat/attachments/finish"));
    await peer.keyboard.press("Escape");
    expect((await released).status()).toBe(200);
    pending.resolve();
    await open.press("Enter");
    await expect(viewer.getByRole("img")).toBeVisible();
    await peer.keyboard.press("Escape");
    await confirmClose(peer, "Fechar foto");
    await expect(peer.getByText(/Foto · Já aberta/)).toBeVisible();
    await expect(open).toHaveCount(0);
  } finally {
    pending.resolve();
    await peer.close();
  }
});

test("losing both outgoing display confirmations cannot reopen a photo after tab transfer", async ({
  page, context, browser, baseURL,
}) => {
  const sender = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  try {
    await meet(sender, page, baseURL!);
    await sender.locator('input[type="file"]').setInputFiles(await photo(sender));
    await sender.getByRole("checkbox", { name: "View once" }).click();
    await sender.getByRole("button", { name: "Send", exact: true }).click();
    let downloads = 0;
    let dropped = 0;
    context.on("response", response => {
      if (response.url().endsWith("/chat/attachments/open") && response.ok()) downloads++;
    });
    await page.route("**/chat/attachments/finish", async route => {
      if (!route.request().postData()?.includes('"action":"display"')) return route.continue();
      dropped++;
      await route.abort("connectionreset");
    });
    const open = { name: "Abrir foto uma vez" };
    await page.getByRole("button", open).click();
    await expect(page.getByRole("dialog").getByRole("img")).toBeVisible();
    await expect.poll(() => dropped).toBe(2);
    await page.keyboard.press("Escape");
    await confirmClose(page, "Fechar foto");
    const tab = await context.newPage();
    await tab.goto("/pt-br");
    await tab.getByRole("button", { name: "Assumir controle" }).click();
    await expect(tab.getByText(/Foto · Já aberta/)).toBeVisible();
    await expect(tab.getByRole("button", open)).toHaveCount(0);
    expect(downloads).toBe(1);
  } finally {
    await sender.close();
  }
});

test("a lost display acknowledgment recovers the same photo once and reconnecting never reopens it", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(45_000);
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  try {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await meet(page, peer, baseURL!);
    await page.locator('input[type="file"]').setInputFiles(await photo(page));
    await page.getByRole("checkbox", { name: "View once" }).click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    const open = peer.getByRole("button", { name: "Abrir foto uma vez" });
    const viewer = peer.getByRole("dialog");
    let downloads = 0;
    peer.on("response", (response) => {
      if (response.url().endsWith("/chat/attachments/open") && response.status() === 200) downloads++;
    });
    // Drop the first response to each phase after the API commits it.
    const reconciled = Promise.withResolvers<void>();
    let replies = 0;
    await peer.route("**/chat/attachments/finish", async (route) => {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      replies++;
      if (replies <= 2) await expect(viewer.locator("img")).toBeHidden();
      else await expect(viewer.locator("img")).toBeVisible();
      if (replies % 2) await route.abort("connectionreset");
      else await route.fulfill({ response });
      if (replies === 4) reconciled.resolve();
    });
    await open.click();
    await expect(viewer.getByRole("img")).toBeVisible();
    await expect(viewer.getByRole("img")).toHaveJSProperty("naturalWidth", 320);
    await reconciled.promise;
    await peer.context().setOffline(true);
    await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
    await expect(viewer).toHaveCount(0);
    await peer.context().setOffline(false);
    await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible({ timeout: 12_000 });
    await expect(peer.getByText(/Foto · Já aberta/)).toBeVisible();
    await expect(viewer).toHaveCount(0);
    await expect(open).toHaveCount(0);
    expect(downloads).toBe(1);
  } finally {
    await peer.close();
  }
});

callTest("resizing a Voice chat keeps the photo open until the Guest confirms closing it", async ({
  page, browser, baseURL,
}) => {
  const wide = { width: 1100, height: 820 };
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: wide });
  try {
    await page.setViewportSize(wide);
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const guest of [page, peer]) {
      await guest.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(() => {});
      });
    }
    await Promise.all([
      enter(page, baseURL!, "en", "NL", "BE", "voice"),
      enter(peer, baseURL!, "pt-br", "BE", "NL", "voice"),
    ]);
    await expect(peer.getByRole("textbox")).toBeEnabled();
    await peer.locator('input[type="file"]').setInputFiles(await photo(peer));
    await peer.getByRole("checkbox", { name: "Visualização única" }).click();
    await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    const open = page.getByRole("button", { name: "Open photo once" });
    await open.click();
    const viewer = page.getByRole("dialog");
    await expect(viewer.getByRole("img")).toBeVisible();
    const src = await viewer.getByRole("img").getAttribute("src");
    await page.setViewportSize({ width: 320, height: 720 });
    await expect(viewer.getByRole("img")).toBeInViewport();
    await expect(viewer.getByRole("img")).toHaveAttribute("src", src!);
    await page.keyboard.press("Escape");
    await confirmClose(page, "Close photo");
    await page.getByRole("button", { name: /^Show chat/ }).click();
    await expect(page.getByText(/Photo · Opened/)).toBeVisible();
    await expect(viewer).toHaveCount(0);
    await expect(open).toHaveCount(0);
  } finally {
    await peer.close();
  }
});

for (const mode of ["voice", "video"] as const) {
  callTest(`Guests can share a view-once photo in portrait and landscape ${mode} chat`, async ({
    page, browser, baseURL, isMobile,
  }) => {
    callTest.setTimeout(60_000);
    const select = (control: Locator) => isMobile ? control.tap() : control.press("Space");
    await page.setViewportSize({ width: 320, height: 720 });
    const peer = await browser.newPage({
      viewport: page.viewportSize(), reducedMotion: "reduce", isMobile, hasTouch: isMobile, colorScheme: "dark",
    });
    try {
      for (const guest of [page, peer]) {
        await guest.addInitScript(() => {
          navigator.mediaDevices.getUserMedia = () => new Promise<MediaStream>(() => {});
        });
      }
      await Promise.all([
        enter(page, baseURL!, "en", "AR", "CL", mode),
        enter(peer, baseURL!, "pt-br", "CL", "AR", mode),
      ]);
      for (const guest of [page, peer]) await select(guest.getByRole("button", { name: /^(Show chat|Mostrar chat)/ }));
      for (const viewport of [{ width: 320, height: 720 }, { width: 720, height: 320 }]) {
        for (const [sender, recipient] of [[page, peer], [peer, page]] as const) {
          await sender.setViewportSize(viewport);
          await sender.locator('input[type="file"]').setInputFiles(await photo(sender));
          const once = sender.getByRole("checkbox", { name: /View once|Visualização única/ });
          await select(once);
          await expect(once).toBeChecked();
          await expect(sender.getByText(/authorized administrator|administrador autorizado/)).toHaveCount(0);
          const send = sender.getByRole("button", { name: /^(Send|Enviar)$/ });
          await expect(send).toBeInViewport({ ratio: 1 });
          await select(send);
          await expect(recipient.getByRole("button", { name: /Open photo once|Abrir foto uma vez/ }))
            .toHaveCount(viewport.width === 320 ? 1 : 2);
        }
      }
    } finally {
      await peer.close();
    }
  });
}
