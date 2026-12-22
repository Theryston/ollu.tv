import { expect } from "@playwright/test";
import { countrySelector, test } from "./country-selector";

test("Start waits in the chosen Mode and Cancel, Escape and Back each end the search", async ({
  page, context, baseURL,
}) => {
  await context.addCookies([{ name: "ollu.origin", value: "BR", url: baseURL! }]);
  await page.addInitScript(() => {
    // An HTTP page on a LAN address lacks secure-context browser APIs.
    Object.defineProperty(crypto, "randomUUID", { value: undefined });
    localStorage.setItem("ollu.country-room", "DE");
  });
  await page.goto("/en");
  const start = page.getByRole("button", { name: "Start chatting" });
  for (const mode of ["Text", "Voice", "Video"]) {
    const radio = page.getByRole("radio", { name: mode });
    await radio.click();
    await expect(page.getByRole("status", { name: "Online now" })).toContainText("online");
    await start.click();
    if (mode === "Text") {
      await page.getByRole("checkbox", { name: /18/ }).check();
      await page.getByRole("button", { name: "Continue" }).click();
    }
    await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
    await expect(page.getByText(`Germany · ${mode}`, { exact: true })).toBeVisible();
    await expect(page.getByRole("timer")).toHaveText(/00:0[1-9]/);
    if (mode === "Text") await page.getByRole("button", { name: "Cancel" }).click();
    else if (mode === "Voice") await page.keyboard.press("Escape");
    else await page.goBack();
    await expect(start).toBeFocused();
    await expect(countrySelector(page)).toContainText("Germany");
    await expect(radio).toBeChecked();
  }
});

test("an unknown Origin can retry a fresh estimate without losing the target", async ({
  page, context, baseURL,
}) => {
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "DE"));
  await page.goto("/en");
  await expect(page.getByRole("status", { name: "Online now" })).toContainText("online");
  await page.getByRole("button", { name: "Start chatting" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#entry").getByRole("alert")).toContainText("estimate your country");
  await context.addCookies([{ name: "ollu.origin", value: "BR", url: baseURL! }]);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await expect(page.getByText("Germany · Text")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(countrySelector(page)).toContainText("Germany");
});

test("the visitor reviews changed choices and can keep waiting or restart in another Mode", async ({
  page, context, baseURL,
}) => {
  test.setTimeout(45_000);
  // Install before the app samples performance.now(). A first clock install
  // during the Search would reset its monotonic time origin.
  await page.clock.install();
  await context.addCookies([{ name: "ollu.origin", value: "FI", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("ollu.country-room", "FI"));
  await page.goto("/en");
  const start = page.getByRole("button", { name: "Start chatting" });
  await expect(page.getByRole("status", { name: "Online now" })).toContainText("online");
  await start.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Finland · Text");
  const tab = await context.newPage();
  await tab.goto("/en");
  await expect(tab.getByRole("status", { name: "Online now" })).toContainText("online");
  await tab.getByRole("radio", { name: "Voice" }).click();
  await expect(tab.locator("figcaption")).toContainText("FI · Voice");
  // The tab that made the choice updates optimistically. Wait for the
  // original tab to receive it while its open dialog still shows Text.
  await expect(page.locator("figcaption")).toContainText("FI · Voice");
  await expect(dialog).toContainText("Finland · Text");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator("#entry").getByRole("alert")).toContainText("Finland · Voice");
  await expect(page.getByRole("timer")).toHaveCount(0);
  await start.click();
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  await expect(tab.getByText("Your search is open in another tab.")).toBeVisible();
  const change = page.getByRole("button", { name: "Change country or mode" });
  await expect(change).toHaveCount(0);
  // A device clock correction cannot skip the actual wait or restart it.
  await page.clock.setFixedTime(Date.now() + 60_000);
  await expect(page.getByRole("timer")).toHaveText(/00:0[1-9]/);
  await expect(change).toHaveCount(0);
  await page.clock.setFixedTime(Date.now() - 60_000);
  await expect(change).toBeVisible({ timeout: 22_000 });
  await expect(page.getByRole("timer")).toHaveText(/00:2[0-9]/);
  await change.click();
  await dialog.getByRole("button", { name: "Keep waiting" }).click();
  await expect(change).toBeVisible();
  await change.click();
  await dialog.getByRole("radio", { name: "Video" }).click();
  await dialog.getByRole("button", { name: "Start new search" }).click();
  await expect(page.getByText("Finland · Video", { exact: true })).toBeVisible();
  await expect(tab.getByText("Finland · Video", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(tab.getByRole("radio", { name: "Video" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Video" })).toBeChecked();
});
