import { expect, test, type Page } from "@playwright/test";
import { enter } from "./match-helpers";

async function draft(page: Page, index: number) {
  await page.getByRole("button", { name: "Report", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("radio").first()).toContainText("Current");
  await dialog.getByRole("radio").nth(index).click();
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "Other", exact: true }).click();
  await dialog.getByRole("textbox").fill("Synthetic case");
  return dialog;
}

test("a repeat encounter survives a previous Report and a failed save, then ends on successful retry", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(80_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    await enter(page, baseURL!, "en", "IS", "IE", "text");
    await enter(peer, baseURL!, "pt-br", "IE", "IS", "text");
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(peer.getByRole("button", { name: "Cancelar" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Report", exact: true })).toBeEnabled({ timeout: 25_000 });
    const dialog = await draft(page, 1);
    const send = dialog.getByRole("button", { name: "Submit report" });
    await send.click();
    await expect(dialog.getByRole("status")).toHaveText("Report received.");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await draft(page, 0);
    await page.route("**/reports", route => route.abort(), { times: 1 });
    await send.click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(peer.getByRole("button", { name: "Denunciar", exact: true })).toBeEnabled();
    await send.click();
    await expect(dialog.getByRole("status")).toHaveText("Report received.");
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect(peer.getByRole("button", { name: "Cancelar" })).toBeVisible();
  } finally {
    await peer.close();
  }
});

test("the partner can leave mid-draft without replacing the selected Conversation", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(55_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    await enter(page, baseURL!, "en", "PT", "LU", "text");
    await enter(peer, baseURL!, "pt-br", "LU", "PT", "text");
    const dialog = await draft(page, 0);
    await peer.getByRole("button", { name: "Sair", exact: true }).click();
    await expect(dialog.getByRole("radio")).not.toContainText("Current", { timeout: 10_000 });
    await expect(dialog.getByRole("radio")).toBeChecked();
    await expect(dialog.getByRole("textbox")).toHaveValue("Synthetic case");
    await dialog.getByRole("button", { name: "Submit report" }).click();
    await expect(dialog.getByRole("status")).toHaveText("Report received.");
  } finally {
    await peer.close();
  }
});
