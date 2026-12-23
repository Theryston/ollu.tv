import { expect, test } from "@playwright/test";
import { enter } from "./match-helpers";

test("a search stops before reporting and resumes only by choice at the back of the queue", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(75_000);
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  const newcomer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await enter(page, baseURL!, "en", "GH", "AU", "text");
    await enter(peer, baseURL!, "en", "AU", "GH", "text");
    await peer.getByRole("button", { name: "Leave", exact: true }).click();
    const report = page.getByRole("button", { name: "Report a recent conversation" });
    await expect(report).toBeVisible();
    await report.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Report a conversation" });
    const resume = page.getByRole("dialog", { name: "Search again?" });
    await expect(dialog).toContainText("lost your place");
    await enter(newcomer, baseURL!, "en", "AU", "GH", "text");
    await expect(newcomer.getByRole("timer")).toHaveText(/00:0[1-9]/);
    await expect(dialog.getByRole("textbox")).toBeEditable();
    await page.keyboard.press("Escape");
    await expect(resume).toContainText("back of the queue");
    await resume.getByRole("button", { name: "Stay home" }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await newcomer.getByRole("button", { name: "Cancel" }).click();
    await expect(newcomer.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await page.getByRole("button", { name: "Start chatting" }).click();
    await expect(page.getByRole("timer")).toHaveText(/00:0[2-9]/);
    await report.click();
    await dialog.getByRole("radio", { name: /Australia/ }).click();
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: "Other" }).click();
    await dialog.getByRole("button", { name: "Submit report" }).click();
    await expect(dialog.getByRole("status")).toHaveText("Report received.");
    await page.keyboard.press("Escape");
    await expect(resume).toContainText("Australia · Text");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/resume-en-${info.project.name}.png` });
    await resume.getByRole("button", { name: "Search again" }).click();
    await expect(page.getByRole("timer")).toHaveText(/00:0[01]/);
    await expect(page.getByText("Australia · Text", { exact: true })).toBeVisible();
  } finally {
    await Promise.all([peer.close(), newcomer.close()]);
  }
});

test("an expired report explains the deadline and leaves the search canceled", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ colorScheme: "dark" });
  const peer = await browser.newPage({ reducedMotion: "reduce" });
  try {
    await enter(page, baseURL!, "pt-br", "GH", "PT", "text");
    await enter(peer, baseURL!, "en", "PT", "GH", "text");
    await peer.getByRole("button", { name: "Leave", exact: true }).click();
    await page.getByRole("button", { name: "Denunciar uma conversa recente" }).click();
    const dialog = page.getByRole("dialog", { name: "Denunciar uma conversa" });
    await expect(dialog).toContainText("perdeu seu lugar na fila");
    await dialog.getByRole("radio", { name: /Portugal/ }).click();
    await dialog.getByRole("combobox").click();
    await page.getByRole("option", { name: "Outro" }).click();
    await page.route("**/reports", (route) => route.fulfill({
      status: 410,
      headers: { "Access-Control-Allow-Origin": new URL(baseURL!).origin, "Access-Control-Allow-Credentials": "true" },
    }));
    const send = dialog.getByRole("button", { name: "Enviar denúncia" });
    await send.click();
    await expect(dialog.getByRole("alert")).toContainText("10 minutos");
    await expect(send).toBeDisabled();
    await page.keyboard.press("Escape");
    const resume = page.getByRole("dialog", { name: "Buscar de novo?" });
    await expect(resume).toContainText("fim da fila");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/resume-pt-br-${info.project.name}.png` });
    await resume.getByRole("button", { name: "Ficar na página inicial" }).click();
    await expect(page.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
  } finally {
    await peer.close();
  }
});
