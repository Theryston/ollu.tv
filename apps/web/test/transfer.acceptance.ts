import { expect, test, type Page } from "@playwright/test";

async function start(page: Page, baseURL: string, origin: string, target: string) {
  await page.context().addCookies([{ name: "ollu.origin", value: origin, url: baseURL }]);
  await page.addInitScript((room) => {
    localStorage.setItem("ollu.country-room", room);
    localStorage.setItem("ollu.mode", "voice");
  }, target);
  await page.goto(new URL("/en", baseURL).href);
  await expect(page.getByRole("status", { name: "Online now" })).toContainText("online");
  await page.getByRole("button", { name: "Start chatting" }).click();
  await page.getByRole("checkbox", { name: /18/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
}

test("one tab takes over a search, responds in the background and hands the same match back", async ({
  page, context, browser, baseURL,
}, info) => {
  const shots = process.env.OLLU_EVIDENCE_DIR;
  await start(page, baseURL!, "US", "BR");
  await expect(page.getByRole("heading", { name: "Searching" })).toBeVisible();
  const tab = await context.newPage();
  await tab.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await tab.goto("/pt-br");
  await expect(tab.getByText("Brasil · Voz", { exact: true })).toBeVisible();
  const home = await page.title();
  const localizedHome = await tab.title();
  await expect(tab.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  await expect(tab.getByRole("button", { name: "Começar a conversar" })).toHaveCount(0);
  await tab.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Cancel" })).toBeVisible();
  const take = tab.getByRole("button", { name: "Assumir controle" });
  await expect(take).toBeInViewport();
  await expect(tab.getByRole("application")).toHaveAttribute("aria-busy", "false");
  if (shots) await tab.screenshot({ path: `${shots}/observer-${info.project.name}.png` });
  await take.press("Enter");
  await expect(tab.getByRole("button", { name: "Cancelar" })).toBeVisible();
  const retake = page.getByRole("button", { name: "Take control" });
  await expect(retake).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel" })).toHaveCount(0);
  await page.bringToFront();
  const partner = await browser.newPage({ viewport: page.viewportSize() });
  try {
    await start(partner, baseURL!, "salvador", "US");
    await expect(partner.getByRole("heading", { name: "Match found" })).toBeVisible();
    await expect(tab.getByRole("heading", { name: "Encontramos alguém" })).toBeVisible();
    await expect(tab).toHaveTitle("Encontramos alguém — Ollu.tv");
    await expect(page).toHaveTitle("Match found — Ollu.tv");
    await expect(page.getByText("Salvador, Brazil", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Leave", exact: true })).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/transfer-${info.project.name}.png` });
    await retake.click();
    await expect(take).toBeVisible();
    await expect(tab.getByRole("button", { name: "Sair", exact: true })).toHaveCount(0);
    await expect(page.getByText("Salvador, Brazil", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(partner.getByRole("heading", { name: "The other person left" })).toBeVisible();
    await expect(tab.getByRole("button", { name: "Começar a conversar" })).toBeVisible();
    await expect(page).toHaveTitle(home);
    await expect(tab).toHaveTitle(localizedHome);
    await expect(partner).toHaveTitle(home);
  } finally {
    await partner.close();
  }
});
