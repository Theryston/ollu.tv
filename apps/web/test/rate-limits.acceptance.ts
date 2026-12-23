import { expect, test } from "@playwright/test";
import { start } from "./match-helpers";

for (const locale of ["en", "pt-br"] as const) {
  test(`Guest and Search limits show retry guidance and permit recovery in ${locale}`, async ({
    page, context, baseURL,
  }, info) => {
    const shots = process.env.OLLU_EVIDENCE_DIR;
    await page.emulateMedia({ reducedMotion: "reduce", colorScheme: locale === "en" ? "light" : "dark" });
    await context.addCookies([{ name: "ollu.origin", value: "NZ", url: baseURL! }]);
    const limited = { reason: "rate-limited", retryAfterSeconds: 2 };
    let blocked = true;
    await page.route("**/guest/session", (route) => blocked
      ? route.fulfill({ status: 429, json: limited })
      : route.continue());
    let reject = true;
    await page.routeWebSocket((url) => url.pathname === "/socket.io/", (route) => {
      const server = route.connectToServer();
      route.onMessage((message) => {
        if (reject && typeof message === "string" && message.includes('"action":"start"')) {
          reject = false;
          const id = /^42(\d+)/.exec(message)![1];
          return route.send(`43${id}[${JSON.stringify({ ok: false, ...limited })}]`);
        }
        server.send(message);
      });
    });
    await page.goto("/" + locale);
    const warning = page.locator("#entry").getByRole("alert");
    const hint = locale === "en" ? /in 2 seconds/ : /em 2 segundos/;
    await expect(warning).toContainText(hint);
    await warning.scrollIntoViewIfNeeded();
    if (shots) await page.screenshot({ path: `${shots}/guest-limit-${locale}-${info.project.name}.png` });
    blocked = false;
    await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online", { timeout: 10_000 });
    await start(page);
    await expect(warning).toContainText(hint);
    await warning.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/search-limit-${locale}-${info.project.name}.png` });
    await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).press("Enter");
    await expect(page.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();
  });
}
