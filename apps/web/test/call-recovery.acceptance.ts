import { callTest as test } from "./call-test";
import { expect, type Page } from "@playwright/test";
import { downloadRecording, recordingFor } from "../../api/test/recorded-call";
import { toneDurations } from "../../../packages/media-test/inspect";
import { elapsed, hears, supplyMicrophone, token } from "./call-helpers";
import { expectMotion, expectVideoRecording, supplyVideo } from "./video-helpers";
import { enter } from "./match-helpers";

async function endDuringRecovery(page: Page, peer: Page, exit: "next" | "leave" | "expiry") {
  await page.getByRole("textbox").fill("A private draft");
  const offline = performance.now();
  await page.context().setOffline(true);
  await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
  const stoppedAt = await elapsed(peer);
  await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
  await expect(peer.locator("audio, video")).toHaveCount(0);
  if (exit === "expiry") {
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible({ timeout: 18_000 });
    expect(performance.now() - offline).toBeGreaterThanOrEqual(15_000);
    await expect(page.getByRole("textbox")).toHaveCount(0);
  } else {
    await peer.getByRole("button", { name: exit === "next" ? "Próximo" : "Sair", exact: true }).click();
    if (exit === "next") await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    else await expect(peer.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
  }
  await page.context().setOffline(false);
  if (exit === "expiry") {
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("online", { timeout: 10_000 });
  } else {
    const heading = exit === "next" ? "Waiting for someone new" : "Searching";
    await expect(page.getByRole("heading", { name: heading })).toBeVisible({ timeout: 10_000 });
  }
  for (const guest of [page, peer]) {
    await expect(guest.getByRole("textbox")).toHaveCount(0);
    await expect(guest.getByText("First message")).toHaveCount(0);
    await expect(guest.locator("audio, video")).toHaveCount(0);
    expect(await guest.evaluate(() =>
      [window.syntheticMic, window.syntheticCamera].every(track => !track || track.readyState === "ended"),
    )).toBe(true);
  }
  return stoppedAt;
}

for (const mode of ["voice", "video"] as const) {
  test(`${mode} resumes the same Conversation with paused time and no draft replay, then ends during a new interruption`, async ({
    page, browser, baseURL, context, isMobile,
  }, info) => {
    test.setTimeout(100_000);
    const peer = await browser.newPage({ viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce" });
    try {
      const video = mode === "video";
      const supply = video ? supplyVideo : supplyMicrophone;
      await supply(page, true);
      await supply(peer, false);
      await Promise.all([
        enter(page, baseURL!, "en", "MX", "CA", mode),
        enter(peer, baseURL!, "pt-br", "CA", "MX", mode),
      ]);
      const first = await token(page);
      const second = await token(peer);
      const recordings = () => recordingFor(first, second);
      if (isMobile) {
        await page.getByRole("button", { name: "Show chat" }).click();
        await peer.getByRole("button", { name: "Mostrar chat" }).click();
      }
      const send = page.getByRole("button", { name: "Send", exact: true });
      const draft = page.getByRole("textbox");
      await draft.fill("First message");
      await send.click();
      await expect(peer.getByRole("listitem")).toContainText("First message");
      await draft.fill("Still here");
      const live = page.locator('[data-call-stage][data-call-state="active"]');
      await expect(live).toBeVisible({ timeout: 30_000 });
      await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
      // Measure sustained audio from reception, just as we do after recovery.
      // The room clock can already be running when the first tones arrive.
      const audible = await elapsed(page);
      if (video) {
        await Promise.all([expectMotion(page, "blue"), expectMotion(peer, "red")]);
        await page.getByRole("button", { name: "Switch to rear camera" }).click();
        await expectMotion(peer, "green");
        await peer.getByRole("button", { name: "Desligar câmera" }).click();
        await expect(page.locator("[data-call-stage] > video")).toHaveCount(0);
      }
      await expect.poll(() => elapsed(page), { timeout: 8_000 }).toBeGreaterThanOrEqual(audible + 3);
      await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
      await page.getByRole("button", { name: "Mute microphone" }).click();
      await page.getByRole("button", { name: "Mute sound" }).click();
      await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
      const before = await elapsed(page);
      await context.setOffline(true);
      await expect(page.getByRole("heading", { name: "Reconnecting" })).toBeVisible();
      await expect(peer.getByRole("heading", { name: "Reconectando" })).toBeVisible();
      const paused = await elapsed(page);
      expect(paused).toBeGreaterThanOrEqual(before);
      await expect(page.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible();
      await expect(peer.locator('[data-call-stage][data-call-state="interrupted"]')).toBeVisible();
      for (const guest of [page, peer]) {
        await expect(guest.locator("[data-call-stage]")).not.toContainText(/Connecting…|Conectando…/);
        await expect(guest.locator("audio, video")).toHaveCount(0);
        if (video) await expect.poll(() => guest.evaluate(() => window.syntheticCamera?.readyState)).toBe("ended");
        await expect.poll(() => guest.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
        await expect(guest.getByRole("listitem")).toContainText("First message");
      }
      await expect(draft).toHaveValue("Still here");
      await expect(draft).toBeEditable();
      await draft.fill("Still here, can you hear me?");
      await expect(send).toBeDisabled();
      const shots = process.env.OLLU_EVIDENCE_DIR;
      if (shots) await peer.screenshot({ path: `${shots}/reconnecting-${mode}-${info.project.name}.png` });
      await context.setOffline(false);
      await expect(send).toBeEnabled({ timeout: 10_000 });
      await expect(draft).toHaveValue("Still here, can you hear me?");
      await expect(draft).toBeEditable();
      expect(await elapsed(page)).toBeGreaterThanOrEqual(paused);
      await expect(live).toBeVisible({ timeout: 30_000 });
      expect(await elapsed(page)).toBeLessThanOrEqual(paused + 1);
      await expect(peer.getByText("Microfone da outra pessoa silenciado")).toBeVisible();
      if (video) {
        await expectMotion(peer, "green");
        await expect(page.locator("[data-call-stage] > video")).toHaveCount(0);
        await peer.getByRole("button", { name: "Ligar câmera", exact: true }).click();
        await expectMotion(page, "blue");
      }
      expect(await hears(page, 880)).toBe(false);
      expect(await hears(peer, 440)).toBe(false);
      await page.getByRole("button", { name: "Unmute microphone" }).click();
      await page.getByRole("button", { name: "Unmute sound" }).click();
      await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
      // Exercise sustained two-way playback after the late microphone joins.
      const talking = await elapsed(page);
      await expect.poll(() => elapsed(page), { timeout: 8_000 }).toBeGreaterThanOrEqual(talking + 3);
      await Promise.all([expect.poll(() => hears(page, 880)).toBe(true), expect.poll(() => hears(peer, 440)).toBe(true)]);
      await expect(peer.getByRole("listitem")).toHaveCount(1);
      await send.click();
      for (const guest of [page, peer]) {
        await expect(guest.getByRole("listitem")).toHaveCount(2);
        await expect(guest.getByRole("listitem")).toContainText(["First message", "Still here, can you hear me?"]);
        await expect(guest.locator("audio")).toHaveCount(1);
        await expect.poll(() => elapsed(guest)).toBeGreaterThan(paused);
      }
      if (shots) await page.screenshot({ path: `${shots}/resumed-${mode}-${info.project.name}.png` });
      // Exercise departure and expiry in each Mode across the two viewports.
      const exit = video ? (isMobile ? "leave" : "expiry") : (isMobile ? "expiry" : "next");
      const stoppedAt = await endDuringRecovery(page, peer, exit);
      await expect.poll(async () => (await recordings()).map(row => row.status),
        { timeout: 30_000 }).toEqual(["complete", "complete"]);
      const [initial, resumed] = await recordings();
      expect(resumed!.conversation_id).toBe(initial!.conversation_id);
      expect(resumed!.room_sid).not.toBe(initial!.room_sid);
      expect(initial!.retired_at!.getTime()).toBeLessThanOrEqual(resumed!.created_at.getTime());
      expect(resumed!.object_key).not.toBe(initial!.object_key);
      expect(resumed!.egress_id).not.toBe(initial!.egress_id);
      expect(Number(resumed!.elapsed_ms)).toBeGreaterThan(Number(initial!.elapsed_ms));
      expect(Math.abs(Number(resumed!.elapsed_ms) - stoppedAt * 1_000)).toBeLessThan(2_000);
      const paths: string[] = [];
      for (const segment of [initial!, resumed!]) {
        const path = info.outputPath(segment.id + (video ? ".mp4" : ".ogg"));
        await downloadRecording(segment.object_key, path);
        // Both senders begin with a 400 ms marker, including a microphone
        // enabled only after recovery. A late recorder would miss its onset.
        const signals = toneDurations(path, [1200, 1600, 440, 880]);
        expect(Math.min(...signals.slice(0, 2))).toBeGreaterThanOrEqual(360);
        expect(Math.min(...signals.slice(2))).toBeGreaterThanOrEqual(1_500);
        paths.push(path);
      }
      if (video) await expectVideoRecording([initial!, resumed!], paths, info.outputPath("conversation.mp4"));
    } finally {
      await peer.close();
    }
  });
}
