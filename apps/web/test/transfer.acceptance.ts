import { callTest as test } from "./call-test";
import { expect, type Request } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { elapsed, hears, token } from "./call-helpers";
import { expectMotion, expectVideoRecording, supplyVideo } from "./video-helpers";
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

for (const mode of ["voice", "video"] as const) {
  test(`${mode} transfer carries the call and history to one controller and back`, async ({
    page, context, browser, baseURL, isMobile,
  }, info) => {
    test.setTimeout(135_000);
    const video = mode === "video";
    const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
    const resume = Promise.withResolvers<void>();
    const upload = Promise.withResolvers<Request>();
    const releaseUpload = Promise.withResolvers<void>();
    try {
      await supplyVideo(page, true);
      await supplyVideo(peer, false);
      await Promise.all([
        enter(page, baseURL!, "en", "JP", "AU", mode),
        enter(peer, baseURL!, "en", "AU", "JP", mode),
      ]);
      const first = await token(page);
      const second = await token(peer);
      const recordings = () => recordingFor(first, second);
      const recording = page.locator('[data-call-stage][data-call-state="active"]');
      await expect(recording).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => hears(page, 880)).toBe(true);
      await expect.poll(() => hears(peer, 440)).toBe(true);
      if (video) {
        await expectMotion(peer, "red");
        await page.getByRole("button", { name: "Switch to rear camera" }).click();
        await expectMotion(peer, "green");
        await page.getByRole("button", { name: "Turn off camera" }).click();
      }
      await page.getByRole("button", { name: "Mute microphone" }).click();
      await page.getByRole("button", { name: "Mute sound" }).click();
      if (isMobile) {
        for (const guest of [page, peer]) await guest.getByRole("button", { name: "Show chat" }).click();
      }
      await peer.getByRole("textbox").fill("History before transfer");
      await peer.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.getByRole("listitem")).toContainText("History before transfer");

      const tab = await context.newPage();
      await tab.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
      await supplyVideo(tab, true, video ? "camera" : "mic");
      await tab.routeWebSocket(url => url.pathname === "/socket.io/", socket => {
        const server = socket.connectToServer();
        socket.onMessage(async frame => {
          if (typeof frame === "string" && frame.includes('"call:sync"')) await resume.promise;
          server.send(frame);
        });
      });
      await tab.goto("/pt-br");
      const take = tab.getByRole("button", { name: "Assumir controle" });
      await expect(take).toBeVisible();
      await expect(tab.getByRole("textbox")).toHaveCount(0);
      await expect(tab.locator("audio, video")).toHaveCount(0);
      expect(await tab.evaluate(() => !!(window.cameraRequested || window.allowMicrophone || window.syntheticMic))).toBe(false);
      // Hold a photo on the network until the original controller has lost
      // authority, then deliver the original request to the real HTTP API.
      await page.route("**/chat/attachments", async route => {
        upload.resolve(route.request());
        await releaseUpload.promise;
        await route.abort();
      });
      await page.locator('input[type="file"]').setInputFiles({
        name: "photo.png", mimeType: "image/png",
        buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"),
      });
      await expect(page.getByRole("img", { name: "Photo preview" })).toBeVisible();
      await page.getByRole("button", { name: "Send", exact: true }).click();
      const delayed = await upload.promise;
      await expect.poll(() => elapsed(page)).toBeGreaterThan(1);
      const before = await elapsed(page);
      await take.press("Enter");
      const retake = page.getByRole("button", { name: "Take control" });
      await expect(retake).toBeVisible();
      await expect(page.locator("audio, video")).toHaveCount(0);
      await expect(page.getByRole("textbox")).toHaveCount(0);
      expect(await page.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
      if (video) expect(await page.evaluate(() => window.syntheticCamera?.readyState)).toBe("ended");
      // A delayed first response on the new tab must not display a reset clock.
      await expect(tab.getByRole("timer")).toBeVisible();
      expect(await tab.getByRole("timer").innerText()).not.toBe("00:00");
      resume.resolve();
      expect((await context.request.fetch(delayed)).status()).toBe(403);
      releaseUpload.resolve();
      await expect.poll(() => elapsed(tab)).toBeGreaterThanOrEqual(before);
      await expect(tab.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
      expect(await elapsed(tab)).toBeLessThanOrEqual(before + 2);
      await expect(tab.getByRole("button", { name: "Ativar microfone" })).toBeEnabled();
      expect(await tab.evaluate(() => !!(window.cameraRequested || window.allowMicrophone || window.syntheticMic))).toBe(false);
      expect(await hears(tab, 880)).toBe(false);
      await tab.getByRole("button", { name: "Ativar áudio" }).click();
      await expect.poll(() => hears(tab, 880)).toBe(true);
      if (video) {
        await expectMotion(tab, "blue");
        await tab.getByRole("button", { name: "Ligar câmera" }).click();
        await expect(peer.getByText("Waiting for partner’s camera")).toBeVisible();
      }
      await tab.getByRole("button", { name: "Ativar microfone" }).click();
      if (video) await expect.poll(() => hears(peer, 440), { timeout: 10_000 }).toBe(true);
      else await expect(peer.getByText("Waiting for partner’s microphone")).toBeVisible();
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await tab.screenshot({ path: `${shots}/${mode}-transfer-${info.project.name}.png` });
      if (isMobile) await tab.getByRole("button", { name: /Mostrar chat/ }).click();
      await expect(tab.getByRole("listitem")).toContainText("History before transfer");
      await tab.getByRole("textbox").fill("Message from the new controller");
      await tab.getByRole("button", { name: "Enviar", exact: true }).click();
      await expect(peer.getByRole("listitem").last()).toContainText("Message from the new controller");
      const middle = await elapsed(tab);
      await retake.click();
      await expect(take).toBeVisible();
      await expect(tab.locator("audio, video")).toHaveCount(0);
      await expect(tab.getByRole("textbox")).toHaveCount(0);
      await tab.evaluate(video => video ? window.allowCamera!() : window.allowMicrophone!(), video);
      await expect.poll(() => tab.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
      if (video) await expect.poll(() => tab.evaluate(() => window.syntheticCamera?.readyState)).toBe("ended");
      await expect(recording).toBeVisible({ timeout: 30_000 });
      expect(await elapsed(page)).toBeGreaterThanOrEqual(middle);
      expect(await elapsed(page)).toBeLessThanOrEqual(middle + 2);
      await expect.poll(() => hears(peer, 440)).toBe(true);
      await expect.poll(() => hears(page, 880)).toBe(true);
      if (video) await Promise.all([expectMotion(peer, "green"), expectMotion(page, "blue")]);
      if (shots) await page.screenshot({ path: `${shots}/${mode}-return-${info.project.name}.png` });
      if (isMobile) await page.getByRole("button", { name: /Show chat/ }).click();
      await expect(page.getByRole("listitem")).toContainText(["History before transfer", "Message from the new controller"]);
      await expect(peer.getByRole("listitem")).toHaveCount(2);
      await peer.getByRole("button", { name: "Leave", exact: true }).click();
      await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();
      await expect(take).toBeVisible();
      await expect(tab.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect.poll(async () => (await recordings()).map(row => row.status),
        { timeout: 30_000 }).toEqual(["complete", "complete", "complete"]);
      const parts = await recordings();
      expect(new Set(parts.map(row => row.conversation_id)).size).toBe(1);
      expect(new Set(parts.map(row => row.room_sid)).size).toBe(3);
      expect(new Set(parts.map(row => row.egress_id)).size).toBe(3);
      const paths: string[] = [];
      for (const [index, part] of parts.entries()) {
        if (index > 0) {
          const previous = parts[index - 1]!;
          expect(previous.retired_at!.getTime()).toBeLessThanOrEqual(part.created_at.getTime());
          expect(Number(part.elapsed_ms)).toBeGreaterThan(Number(previous.elapsed_ms));
        }
        const path = info.outputPath(`${mode}-transfer-${index}.${video ? "mp4" : "ogg"}`);
        await downloadRecording(part.object_key, path);
        const [outgoing, incoming] = toneDurations(path, [440, 880]);
        expect(incoming).toBeGreaterThan(0);
        if (!video && index === 1) expect(outgoing).toBe(0);
        else expect(outgoing).toBeGreaterThan(0);
        paths.push(path);
      }
      if (video) await expectVideoRecording(parts, paths, info.outputPath("conversation.mp4"));
    } finally {
      resume.resolve();
      releaseUpload.resolve();
      await peer.close();
    }
  });
}
