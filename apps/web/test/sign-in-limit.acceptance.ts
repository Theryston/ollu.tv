import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

for (const locale of ["en", "pt-br"]) {
  test(`Administrator sign-in explains the wait and recovers in ${locale}`, async ({ admin, page, request }, info) => {
    const en = locale === "en";
    const { email, password } = admin;
    const ip = `192.0.2.${(en ? 1 : 2) + (info.project.name === "desktop" ? 0 : 2)}`;
    const headers = { "cf-connecting-ip": ip };
    const login = "http://127.0.0.1:3411/admin/login";
    await page.emulateMedia({ colorScheme: en ? "light" : "dark" });
    await page.route(login, (route) => route.continue({ headers: { ...route.request().headers(), ...headers } }));
    await page.goto("/" + locale + "/admin");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    const field = page.getByLabel(en ? "Password" : "Senha");
    await field.fill(password);
    // Scope the short acceptance window to this synthetic visitor.
    for (let index = 0; index < 6; index++) {
      const attempt = await request.post(login, { headers, data: { email, password: "wrong" } });
      expect(attempt.status()).toBe(401);
    }
    const blocked = page.waitForResponse((reply) => reply.url() === login && reply.request().method() === "POST");
    // Check the first announcement as well as the countdown after React updates.
    const firstAlert = await page.locator("form").evaluateHandle((form) => {
      let announcement: string | null = null;
      const observer = new MutationObserver(() => {
        announcement = form.querySelector('[role="alert"]')?.textContent ?? null;
        if (announcement) observer.disconnect();
      });
      observer.observe(form, { childList: true, subtree: true, characterData: true });
      return () => announcement;
    });
    await field.press("Enter");
    const response = await blocked;
    expect(response.status()).toBe(429);
    const seconds = Number(await response.headerValue("retry-after"));
    expect(seconds).toBeGreaterThan(0);
    const signInAlert = page.locator("form").getByRole("alert");
    const hint = en ? `Try again in ${seconds} second` : `Tente novamente em ${seconds} segundo`;
    await expect(signInAlert).toContainText(hint);
    expect(await firstAlert.evaluate((read) => read())).toContain(hint);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({ path: `${shots}/sign-in-limit-${locale}-${info.project.name}.png` });
    await expect(signInAlert).toContainText(en ? "You can try again now" : "Você já pode tentar novamente", { timeout: 10_000 });
    await field.press("Enter");
    await expect(page.getByRole("heading", { name: en ? "Visitors" : "Visitantes" })).toBeVisible();
  });
}
