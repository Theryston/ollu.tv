import { expect, test } from "@playwright/test";
import { enter, holdAcknowledgments } from "./match-helpers";

test("two independent browsers automatically confirm a Video match and can leave or search again", async ({
  page, browser, baseURL,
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
    await expect(page.getByText("Chat and calls are unavailable in this release.")).toBeVisible();
    const preview = page.getByRole("region", { name: "Preview" });
    await expect(preview.getByRole("img")).toHaveCount(0);
    await expect(preview.getByRole("list")).toHaveCount(0);
    await expect(preview.getByRole("textbox")).toBeDisabled();
    await expect(peer.getByText("Salvador, Brasil", { exact: true })).toBeVisible();
    if (shots) await peer.screenshot({ path: `${shots}/matched-${info.project.name}.png` });
    for (const visitor of [page, peer]) {
      expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible();
    await expect(peer.getByRole("button", { name: "Voltar à página inicial" })).toBeVisible();
    if (shots) await peer.screenshot({ path: `${shots}/departed-${info.project.name}.png` });
    await peer.getByRole("button", { name: "Buscar de novo" }).click();
    await expect(peer.getByRole("heading", { name: "Buscando" })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible();
    await peer.getByRole("button", { name: "Buscar de novo" }).click();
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
  test(`a domestic ${mode} match requests neither microphone nor camera`, async ({ page, browser, baseURL }) => {
    const peer = await browser.newPage();
    try {
      for (const guest of [page, peer]) {
        await guest.addInitScript(() => {
          navigator.mediaDevices.getUserMedia = async () => {
            sessionStorage.setItem("media-requested", "yes");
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
        await expect(guest.getByRole("button", { name: /^(Mute microphone|Silenciar microfone)$/ })).toBeDisabled();
        const camera = guest.getByRole("button", { name: /^(Turn off camera|Desligar câmera)$/ });
        if (mode === "video") await expect(camera).toBeDisabled();
        else await expect(camera).toHaveCount(0);
        expect(await guest.evaluate(() => sessionStorage.getItem("media-requested"))).toBeNull();
      }
      await page.getByRole("button", { name: "Leave", exact: true }).click();
      await expect(peer.getByRole("heading", { name: "A outra pessoa saiu" })).toBeVisible();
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
      await expect(guest.getByRole("button", { name: "View globe" })).toBeVisible();
      await expect(guest.getByRole("button", { name: /microphone|camera/i })).toHaveCount(0);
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
