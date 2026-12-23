import { expect, test, type Page } from "@playwright/test";
import type { Mode } from "@ollu/contracts";
import { enter } from "./match-helpers";

async function meet(page: Page, peer: Page, baseURL: string, mode: Mode) {
  await Promise.all([
    enter(page, baseURL, "en", "FR", "ES", mode),
    enter(peer, baseURL, "pt-br", "ES", "FR", mode),
  ]);
  for (const guest of [page, peer]) {
    await expect(guest.getByRole("heading", { name: /Match found|Encontramos alguém/ })).toBeVisible();
  }
}

test("two Guests exchange ordered messages in Text without using devices", async ({ page, browser, baseURL }, info) => {
  const peer = await browser.newPage({
    viewport: page.viewportSize(), colorScheme: "dark", reducedMotion: "reduce",
  });
  try {
    for (const guest of [page, peer]) {
      await guest.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = async () => {
          sessionStorage.setItem("media-requested", "yes");
          throw new DOMException("Permission denied", "NotAllowedError");
        };
      });
    }
    await meet(page, peer, baseURL!, "text");
    const box = page.getByRole("textbox");
    await expect(box).toBeEnabled();
    await box.fill("Hello!");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(peer.getByRole("listitem")).toContainText("Hello!");
    await peer.getByRole("textbox").fill("Bom dia!");
    await peer.getByRole("button", { name: "Enviar", exact: true }).click();
    for (const guest of [page, peer]) {
      await expect(guest.getByRole("listitem")).toContainText(["Hello!", "Bom dia!"]);
      await expect(guest.locator("time").last()).toHaveAttribute("datetime", /^\d{4}-\d{2}-\d{2}T/);
      await expect(guest.getByRole("textbox")).toHaveValue("");
      await expect(guest.getByRole("button", { name: /^(Show chat|Hide chat|Ocultar chat|Mostrar chat)$/ })).toHaveCount(0);
      expect(await guest.evaluate(() => sessionStorage.getItem("media-requested"))).toBeNull();
    }
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) {
      await page.screenshot({ path: `${shots}/text-${info.project.name}.png` });
      await peer.screenshot({ path: `${shots}/text-dark-${info.project.name}.png` });
    }
  } finally {
    await peer.close();
  }
});

test("keyboard and emoji composition preserve the draft until a valid send", async ({
  page, browser, baseURL, isMobile,
}) => {
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await meet(page, peer, baseURL!, "text");
    const box = page.getByRole("textbox");
    const send = page.getByRole("button", { name: "Send", exact: true });
    await box.fill(" \n ");
    await expect(send).toBeDisabled();
    await box.fill("Hi!");
    await box.press("ArrowLeft");
    await page.getByRole("button", { name: "Add emoji" }).click();
    await page.getByRole("menuitem", { name: "👋" }).click();
    await expect(box).toHaveValue("Hi👋!");
    await expect(box).toBeFocused();
    await box.press("End");
    await box.press(isMobile ? "Enter" : "Shift+Enter");
    await box.pressSequentially("How are you?");
    await expect(box).toHaveValue("Hi👋!\nHow are you?");
    if (isMobile) await send.tap();
    else await box.press("Enter");
    await expect(peer.getByRole("listitem")).toContainText(/Hi👋!\nHow are you\?/);

    const full = "🌿".repeat(2_000);
    await box.fill(full + "!");
    await expect(page.getByRole("region", { name: "Chat" }).getByRole("alert")).toContainText("2,000");
    await expect(send).toBeDisabled();
    await expect(box).toHaveValue(full + "!");
    await box.press("Backspace");
    await expect(send).toBeEnabled();
    await send.click();
    await expect(peer.getByRole("listitem").last()).toContainText(full);
    await expect(box).toHaveValue("");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await peer.close();
  }
});
