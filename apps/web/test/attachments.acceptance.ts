import { expect, test, type Page } from "@playwright/test";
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
