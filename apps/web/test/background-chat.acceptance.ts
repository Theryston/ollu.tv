import { expect, test } from "@playwright/test";
import { enter } from "./match-helpers";

// Chromium's headless shell keeps every tab focused, even when another tab comes to the front.
test.use({ channel: "chromium" });

test("returning to a tab reads only the visible messages and scrolling reads the rest", async ({
  page, context, browser, baseURL,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce", viewport: page.viewportSize() });
  try {
    await Promise.all([
      enter(page, baseURL!, "en", "DK", "SE", "text"),
      enter(peer, baseURL!, "pt-br", "SE", "DK", "text"),
    ]);
    await expect(page.getByRole("textbox")).toBeEnabled();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
    const other = await context.newPage();
    await other.bringToFront();
    await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false);
    const send = async (text: string) => {
      await peer.getByRole("textbox").fill(text);
      await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    };
    await send("First message");
    const delivered = peer.getByRole("img", { name: "Mensagem entregue" });
    const read = peer.getByRole("img", { name: "Mensagem lida" });
    await expect(delivered).toHaveCount(1);
    await send("A long message\n".repeat(90));
    await expect(delivered).toHaveCount(2);
    await page.bringToFront();
    const first = page.getByRole("listitem").first();
    await expect(first).not.toBeInViewport();
    await expect(read).toHaveCount(1);
    await expect(delivered).toHaveCount(1);
    await first.scrollIntoViewIfNeeded();
    await expect(read).toHaveCount(2);
    await other.close();
  } finally {
    await peer.close();
  }
});
