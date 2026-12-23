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

test("a Guest can remove a photo before sharing and the partner can open it again", async ({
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
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toContainText("Sunrise");
      expect(await guest.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const open = peer.getByRole("button", { name: "Abrir foto" });
    for (let attempt = 0; attempt < 2; attempt++) {
      await open.press("Enter");
      const viewer = peer.getByRole("dialog");
      await expect(viewer.getByRole("img")).toHaveJSProperty("naturalWidth", 320);
      if (shots) await peer.screenshot({ path: `${shots}/viewer-${info.project.name}.png` });
      await peer.keyboard.press("Escape");
      await expect(viewer).toHaveCount(0);
      await expect(open).toBeFocused();
    }
  } finally {
    await peer.close();
  }
});

test("unsupported and oversized photos keep the draft, an interrupted 10 MB send retries once", async ({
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
    await expect(page.getByText(/Choose a valid JPEG/)).toBeVisible();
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
    await page.getByRole("button", { name: "Retry send" }).click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("button", { name: /Open photo|Abrir foto/ })).toBeVisible({ timeout: 15_000 });
      await expect(guest.getByRole("listitem")).toHaveCount(1);
      await expect(guest.getByRole("listitem")).toContainText("Keep my caption");
    }
    await peer.getByRole("button", { name: "Abrir foto" }).click();
    await expect(peer.getByRole("dialog").getByRole("img")).toHaveJSProperty("naturalWidth", 320);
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
    const open = peer.getByRole("button", { name: "Abrir vídeo" });
    await expect(open).toBeVisible({ timeout: 15_000 });
    for (const person of [page, peer]) {
      await expect(person.getByRole("listitem")).toHaveCount(1);
      await expect(person.getByRole("listitem")).toContainText("Test pattern");
      expect(await person.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      await open.press("Enter");
      const player = peer.getByRole("dialog").locator("video");
      await expect(player).toHaveJSProperty("videoWidth", 240);
      await player.evaluate((element: HTMLVideoElement) => element.play());
      await expect.poll(() => player.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.1);
      if (shots) await peer.screenshot({ path: `${shots}/video-viewer-${info.project.name}.png` });
      if (!attempt) {
        await peer.keyboard.press("Escape");
        await expect(open).toBeFocused();
      }
    }
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(peer.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open video" })).toHaveCount(0);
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
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("MP4");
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
    await expect(page.getByText(/authorized administrator/)).toBeVisible();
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

for (const kind of ["photo", "video"] as const) {
  test(`a view-once ${kind} survives failed decoding and closes permanently after its first frame`, async ({
    page, browser, baseURL,
  }, info) => {
    test.setTimeout(60_000);
    const peer = await browser.newPage({ reducedMotion: "reduce", colorScheme: "dark", viewport: page.viewportSize() });
    try {
      await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
      await meet(page, peer, baseURL!);
      const clip = kind === "video";
      const sender = clip ? peer : page;
      const recipient = clip ? page : peer;
      const file = clip ? video(info.outputPath("once.webm"), 2) : await photo(sender);
      await sender.locator('input[type="file"]').setInputFiles(file);
      const once = sender.getByRole("checkbox", { name: clip ? "Visualização única" : "View once" });
      await expect(once).not.toBeChecked();
      await once.click();
      await expect(sender.getByText(clip ? /administrador autorizado/ : /authorized administrator/)).toBeVisible();
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await sender.screenshot({ path: `${shots}/once-${kind}-preview-${info.project.name}.png` });
      await sender.getByRole("button", { name: clip ? "Enviar" : "Send", exact: true }).click();
      const open = recipient.getByRole("button", { name: clip ? "Open video once" : "Abrir foto uma vez" });
      await expect(open).toBeVisible();
      await expect(sender.getByRole("listitem").getByRole("button")).toHaveCount(0);
      await expect(recipient.getByRole("listitem").locator("img,video")).toHaveCount(0);
      await recipient.bringToFront();
      await expect(sender.getByRole("img", { name: clip ? /Mensagem lida/ : /Message read/ })).toBeVisible();

      // Keep the real server reservation, response size and MIME type. Only decoding fails.
      await recipient.route("**/chat/attachments/open", async (route) => {
        const response = await route.fetch();
        expect(response.status()).toBe(200);
        await route.fulfill({ response, body: Buffer.alloc((await response.body()).length) });
      }, { times: 1 });
      await open.press("Enter");
      const viewer = recipient.getByRole("dialog");
      await viewer.getByRole("button", { name: clip ? "Try again" : "Tentar novamente" }).click({ timeout: 5_000 });
      const frame = viewer.locator(clip ? "video" : "img");
      await expect(frame).toBeVisible();
      await expect(frame).toHaveJSProperty(clip ? "videoWidth" : "naturalWidth", clip ? 240 : 320);
      if (clip) {
        await frame.evaluate((element: HTMLVideoElement) => element.play());
        await expect.poll(() => frame.evaluate((element: HTMLVideoElement) => element.currentTime)).toBeGreaterThan(0.1);
      }
      if (shots) await recipient.screenshot({ path: `${shots}/once-${kind}-viewer-${info.project.name}.png` });
      await recipient.keyboard.press("Escape");
      await expect(viewer).toHaveCount(0);
      await expect(open).toHaveCount(0);
      await expect(recipient.getByText(clip ? /Video · Opened/ : /Foto · Já aberta/)).toBeFocused();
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

callTest("collapsing a Voice chat closes the view-once viewer and expanding it cannot restore the photo", async ({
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
    await page.setViewportSize({ width: 320, height: 720 });
    await expect(viewer).toHaveCount(0);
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
          const notice = sender.getByText(/authorized administrator|administrador autorizado/);
          await notice.scrollIntoViewIfNeeded();
          await expect(notice).toBeInViewport();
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
