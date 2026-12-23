import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

for (const locale of ["en", "pt-br"]) {
  test(`Administrator sign-in and sign-out stay separate from Guest access in ${locale}`, async ({ admin, page, context }, info) => {
    const en = locale === "en";
    const { email, password } = admin;
    const api = "http://127.0.0.1:3411";
    const guest = () => context.request.post(api + "/guest/session").then((response) => response.json());
    expect(await guest()).toEqual({ status: "ready", ageConfirmed: false });
    await page.emulateMedia({ colorScheme: en ? "light" : "dark" });
    await page.goto(en ? "/admin" : "/pt-br/admin");
    const signIn = page.getByRole("button", { name: en ? "Sign in" : "Entrar" });
    const reports = page.getByRole("heading", { name: en ? "Reports" : "Denúncias" });
    await expect(signIn).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);
    await expect(reports).toHaveCount(0);
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    const field = page.getByLabel(en ? "Password" : "Senha");
    await field.fill("wrong");
    await field.press("Enter");
    await expect(page.locator("form").getByRole("alert")).toContainText(en ? "Incorrect" : "incorretos");
    await field.fill(password);
    // Shared acceptance databases can already contain synthetic Reports.
    await page.route(api + "/admin/reports", (route) => route.fulfill({ json: [] }));
    await signIn.click();
    const directory = page.getByRole("heading", { name: en ? "Visitors" : "Visitantes", exact: true });
    await expect(directory).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/visitors$/);
    const search = page.getByRole("searchbox");
    await search.fill("ffffffff-ffff-7fff-bfff-ffffffffffff");
    await search.press("Enter");
    await expect(page.getByText(en ? "No visitors found." : "Nenhum visitante encontrado.")).toBeVisible();
    await page.getByRole("combobox", { name: en ? "Ban status" : "Status de banimento" }).click();
    await page.getByRole("option", { name: en ? "Banned" : "Banidos", exact: true }).click();
    await expect(page).toHaveURL(/status=banned/);
    await page.reload();
    await expect(search).toHaveValue("ffffffff-ffff-7fff-bfff-ffffffffffff");
    await page.getByRole("button", { name: en ? "Clear filters" : "Limpar filtros" }).click();
    await expect(search).toHaveValue("");
    await expect(page.getByRole("button", { name: en ? "Next page" : "Próxima página" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("visitors-" + locale + ".png") });
    const visitor = page.locator("main li a").first();
    await visitor.press("Enter");
    await expect(page).toHaveURL(/\/admin\/visitors\/[0-9a-f-]+$/);
    const profile = page.url();
    await page.goBack();
    await expect(directory).toBeVisible();
    await page.goForward();
    await expect(page).toHaveURL(profile);
    await page.getByRole("navigation").getByText(en ? "Reports" : "Denúncias").click();
    await expect(page.getByText(en ? "No reports yet." : "Ainda não há denúncias.")).toBeVisible();
    await page.unroute(api + "/admin/reports");
    const flagged = {
      id: "01912345-6789-7000-8000-000000000001",
      conversationId: "01912345-6789-7000-8000-000000000002",
      reporterId: "01912345-6789-7000-8000-000000000003",
      reportedId: "01912345-6789-7000-8000-000000000004",
      reason: "spam", comment: null, submittedAt: Date.now(),
      possibleRepeatAbuse: true, possibleReporterOverlap: true,
    };
    const queue = Array.from({ length: 16 }, (_, index) => ({
      ...flagged,
      id: "01912345-6789-7000-8000-" + String(index + 1).padStart(12, "0"),
      possibleRepeatAbuse: index === 0, possibleReporterOverlap: index === 0,
      comment: index === 15 ? "Synthetic last case" : null,
    }));
    await page.route(api + "/admin/reports", (route) => route.fulfill({ json: queue }));
    await page.getByRole("button", { name: en ? "Refresh" : "Atualizar" }).click();
    await expect(page.getByText(en ? "Possible repeat abuse" : "Possível reincidência")).toBeVisible();
    await expect(page.getByText(en ? "Reporters may be the same person" : "As denúncias podem vir da mesma pessoa")).toBeVisible();
    await page.screenshot({ path: info.outputPath("review-flags-" + locale + ".png"), fullPage: true });
    await expect(reports).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(15);
    await page.getByRole("button", { name: en ? "Next page" : "Próxima página" }).click();
    await expect(page).toHaveURL(/\/admin\/reports\?page=2/);
    await page.reload();
    await expect(page.getByText("Synthetic last case")).toBeVisible();
    await expect(page.getByRole("article")).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("admin-" + locale + ".png") });
    await page.getByRole("button", { name: en ? "Sign out" : "Sair" }).click();
    await expect(signIn).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.reload();
    await expect(reports).toHaveCount(0);
    await page.unroute(api + "/admin/reports");
    await page.goto(profile);
    await expect(page).toHaveURL(/\/admin\/login\?returnTo=/);
    await expect(page.getByRole("navigation")).toHaveCount(0);
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await field.fill(password);
    await signIn.click();
    await expect(page).toHaveURL(profile);
    await expect(page.getByText(en ? "18+ confirmation" : "Confirmação de 18+")).toBeVisible();
    expect(await guest()).toEqual({ status: "ready", ageConfirmed: false });
  });
}
