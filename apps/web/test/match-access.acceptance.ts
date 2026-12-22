import { expect, test } from "@playwright/test";
import { revokeBrowserGuest } from "../../api/test/revoke-browser-guest";
import { enter, holdAcknowledgments } from "./match-helpers";

for (const phase of ["Connecting", "Match found"] as const) {
  test(`loss of access during ${phase} clears private controls and protects the other Guest`, async ({
    page, context, browser, baseURL,
  }) => {
    const peer = await browser.newPage();
    const mode = phase === "Connecting" ? "voice" : "video";
    try {
      if (phase === "Connecting") await holdAcknowledgments(peer);
      expect((await context.cookies()).some(({ name }) => name === "ollu.guest")).toBe(false);
      await Promise.all([
        enter(page, baseURL!, "en", "IT", "GR", mode),
        enter(peer, baseURL!, "en", "GR", "IT", mode),
      ]);
      await expect(page.getByRole("heading", { name: phase })).toBeVisible();
      await expect(peer.getByRole("heading", { name: phase })).toBeVisible();
      const cookie = (await context.cookies()).find(({ name }) => name === "ollu.guest");
      expect(cookie?.httpOnly).toBe(true);
      await revokeBrowserGuest(cookie!.value);
      const notice = phase === "Connecting" ? "Searching" : "The other person left";
      await expect(peer.getByRole("heading", { name: notice })).toBeVisible({ timeout: 4_000 });
      await expect(peer.getByText(/banned|access denied|archived/i)).toHaveCount(0);
      await expect(page.getByRole("status", { name: "Online now" })).toHaveText("Live count unavailable");
      await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
      await expect(page.getByRole("button", { name: /^(Cancel|Next|Leave)$/ })).toHaveCount(0);
    } finally {
      await peer.close();
    }
  });
}
