import { callTest as test } from "./call-test";
import { expect } from "@playwright/test";
import { enter, holdAcknowledgments } from "./match-helpers";

test("confirming an exit from the logo leaves Video and automatically requeues the partner", async ({
  page, browser, baseURL, isMobile,
}, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    // Hold one real reply to observe the reservation before either side learns the result.
    const replies = await holdAcknowledgments(peer);
    await enter(page, baseURL!, "en", "salvador", "US", "video");
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await enter(peer, baseURL!, "pt-br", "US", "BR", "video");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    await expect(page.getByRole("heading", { name: "Connecting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Conectando" })).toBeVisible();
    await expect.poll(() => replies.length).toBe(1);
    if (shots) await page.screenshot({ path: `${shots}/connecting-${info.project.name}.png` });
    await page.keyboard.press("Escape");
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    replies.shift()!();
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect.poll(() => replies.length).toBe(1);
    replies.shift()!();
    await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    const conversation = page.getByRole("region", { name: "Conversation", exact: true });
    await expect(conversation).toBeVisible();
    await expect(conversation.getByText("Preview", { exact: true })).toHaveCount(0);
    await expect(conversation.getByRole("button", { name: "View globe" })).toHaveCount(0);
    if (isMobile) {
      await expect(conversation.getByRole("region", { name: "Chat" })).toHaveCount(0);
      await conversation.getByRole("button", { name: "Show chat" }).click();
    }
    await expect(conversation.getByRole("button", { name: "Hide chat" })).toHaveCount(1);
    await expect(conversation.getByText("Chat and calls are unavailable in this release.")).toHaveCount(0);
    await expect(conversation.getByText("Video", { exact: true })).toBeVisible();
    await expect(conversation.getByRole("button", { name: "Report" })).toBeDisabled();
    await expect(peer.getByRole("button", { name: "Denunciar" })).toBeDisabled();
    await expect(conversation.getByRole("img")).toHaveCount(0);
    await expect(conversation.getByRole("list")).toHaveCount(0);
    await expect(conversation.getByRole("textbox")).toBeEnabled();
    await expect(peer.getByText("Salvador, Brasil", { exact: true })).toBeVisible();
    if (shots) await peer.screenshot({ path: `${shots}/matched-${info.project.name}.png` });
    for (const visitor of [page, peer]) {
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    const logo = conversation.getByRole("button", { name: "ollu.tv", exact: true });
    await logo.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(logo).toBeFocused();
    await expect(peer.getByRole("region", { name: "Conversa", exact: true })).toBeVisible();
    await logo.press("Enter");
    await dialog.getByRole("button", { name: "Leave conversation" }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    await expect(peer.getByText("Brasil · Vídeo", { exact: true })).toBeVisible();
    await expect(peer.getByRole("button", { name: "Buscar de novo" })).toHaveCount(0);
    if (shots) await peer.screenshot({ path: `${shots}/requeued-${info.project.name}.png` });
    await peer.keyboard.press("Escape");
    await expect(peer.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("Next starts a fresh search and both recent partners can wait or cancel", async ({
  page, browser, baseURL,
}, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    await enter(page, baseURL!, "en", "salvador", "US", "video");
    await enter(peer, baseURL!, "pt-br", "US", "BR", "video");
    const next = page.getByRole("button", { name: "Next", exact: true });
    await expect(next).toBeInViewport();
    await expect(peer.getByRole("button", { name: "Próximo", exact: true })).toBeInViewport();
    await next.press("Enter");
    await expect(page.getByRole("heading", { name: "Waiting for someone new" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "Aguardando alguém novo" })).toBeVisible();
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await peer.screenshot({ path: `${shots}/recent-${info.project.name}.png` });
    await peer.getByRole("button", { name: "Cancelar" }).click();
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

for (const [mode, country] of [["voice", "AT"], ["video", "SK"]] as const) {
  test(`a domestic ${mode} match handles declined permissions with a receive-only call`, async ({ page, browser, baseURL }) => {
    test.setTimeout(65_000);
    const peer = await browser.newPage();
    try {
      for (const guest of [page, peer]) {
        await guest.addInitScript(() => {
          navigator.mediaDevices.getUserMedia = async (constraints) => {
            if (constraints?.video) sessionStorage.setItem("camera-requested", "yes");
            if (constraints?.audio) sessionStorage.setItem("microphone-requested", "yes");
            throw new DOMException("Permission denied", "NotAllowedError");
          };
        });
      }
      await Promise.all([
        enter(page, baseURL!, "en", country, country, mode),
        enter(peer, baseURL!, "pt-br", country, country, mode),
      ]);
      await expect(page.getByRole("heading", { name: "Match found" })).toBeVisible();
      await expect(peer.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
      for (const guest of [page, peer]) {
        const retryMic = guest.getByRole("button", { name: /^(Retry microphone|Tentar usar o microfone novamente)$/ });
        await expect(retryMic).toBeEnabled();
        await expect(retryMic).toHaveText(/^(Retry|Tentar)$/);
        await expect(retryMic).toBeInViewport({ ratio: 1 });
        await expect(guest.getByText(/^(Your microphone is unavailable|Seu microfone está indisponível)$/)).toBeVisible();
        await expect(guest.getByText(/^(Partner's microphone is unavailable|Microfone da outra pessoa indisponível)$/)).toBeVisible();
        await expect(guest.getByRole("button", { name: /^(Report|Denunciar)$/ })).toBeDisabled();
        const camera = guest.getByRole("button", { name: /^(Retry camera|Tentar usar a câmera novamente)$/ });
        if (mode === "video") {
          await expect(camera).toBeEnabled();
          await expect(camera).toHaveText(/^(Retry|Tentar)$/);
          await expect(camera).toBeInViewport({ ratio: 1 });
          await expect(guest.getByText(/^(Your camera is unavailable|Sua câmera está indisponível)$/)).toBeVisible();
        } else await expect(camera).toHaveCount(0);
        await expect.poll(() => guest.evaluate(() => sessionStorage.getItem("microphone-requested"))).toBe("yes");
        await expect(guest.locator('[data-call-stage][data-call-state="active"]')).toBeVisible({ timeout: 30_000 });
        expect(await guest.evaluate(() => sessionStorage.getItem("camera-requested"))).toBe(mode === "video" ? "yes" : null);
        if (mode === "video") {
          await expect(guest.getByText(/^(Partner's camera is unavailable|Câmera da outra pessoa indisponível)$/)).toBeVisible();
          await expect(guest.locator("[data-call-stage] video")).toHaveCount(0);
        }
      }
      await page.getByRole("button", { name: "Leave", exact: true }).click();
      await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
    } finally {
      await peer.close();
    }
  });
}

test("a different Mode and a one-sided country choice stay queued while a reciprocal pair matches", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(50_000);
  const otherMode = await browser.newPage();
  const otherCountry = await browser.newPage();
  const peer = await browser.newPage();
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "CZ", "PL", "text"),
      enter(otherMode, baseURL!, "en", "PL", "CZ", "video"),
      enter(otherCountry, baseURL!, "en", "PL", "HU", "text"),
    ]);
    for (const guest of [page, otherMode, otherCountry]) {
      await expect(guest.getByRole("heading", { name: "Searching" })).toBeVisible();
    }
    await enter(peer, baseURL!, "en", "PL", "CZ", "text");
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("heading", { name: "Match found" })).toBeVisible();
      await expect(guest.getByRole("region", { name: "Chat", exact: true })).toBeVisible();
      await expect(guest.getByRole("button", { name: "View globe" })).toHaveCount(0);
      await expect(guest.getByRole("button", { name: /microphone|camera/i })).toHaveCount(0);
      await expect(guest.getByRole("button", { name: "Report" })).toBeDisabled();
    }
    for (const guest of [otherMode, otherCountry]) {
      await expect(guest.getByRole("heading", { name: "Searching" })).toBeVisible();
      await guest.getByRole("button", { name: "Cancel" }).click();
    }
    await page.getByRole("button", { name: "Leave", exact: true }).click();
  } finally {
    await Promise.all([otherMode.close(), otherCountry.close(), peer.close()]);
  }
});
