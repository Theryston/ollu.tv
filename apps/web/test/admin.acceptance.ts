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
    await expect(reports).toHaveCount(0);
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    const field = page.getByLabel(en ? "Password" : "Senha");
    await field.fill("wrong");
    await field.press("Enter");
    await expect(page.locator("form").getByRole("alert")).toContainText(en ? "Incorrect" : "incorretos");
    await field.fill(password);
    // Shared acceptance databases can already contain synthetic Reports.
    await page.route("**/admin/reports", (route) => route.fulfill({ json: [] }));
    await signIn.click();
    await expect(page.getByText(en ? "No reports yet." : "Ainda não há denúncias.")).toBeVisible();
    await page.unroute("**/admin/reports");
    await page.route("**/admin/reports", (route) => route.fulfill({ json: [{
      id: "01912345-6789-7000-8000-000000000001",
      conversationId: "01912345-6789-7000-8000-000000000002",
      reporterId: "01912345-6789-7000-8000-000000000003",
      reportedId: "01912345-6789-7000-8000-000000000004",
      reason: "spam", comment: null, submittedAt: Date.now(),
      possibleRepeatAbuse: true, possibleReporterOverlap: true,
    }] }), { times: 1 });
    await page.getByRole("button", { name: en ? "Refresh" : "Atualizar" }).click();
    await expect(page.getByText(en ? "Possible repeat abuse" : "Possível reincidência")).toBeVisible();
    await expect(page.getByText(en ? "Reporters may be the same person" : "As denúncias podem vir da mesma pessoa")).toBeVisible();
    await page.screenshot({ path: info.outputPath("review-flags-" + locale + ".png"), fullPage: true });
    await expect(reports).toBeVisible();
    await page.reload();
    await expect(reports).toBeVisible();
    await page.screenshot({ path: info.outputPath("admin-" + locale + ".png") });
    await page.getByRole("button", { name: en ? "Sign out" : "Sair" }).click();
    await expect(signIn).toBeVisible();
    await page.reload();
    await expect(reports).toHaveCount(0);
    expect(await guest()).toEqual({ status: "ready", ageConfirmed: false });
  });
}
