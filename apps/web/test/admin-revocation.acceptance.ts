import { expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { test } from "./admin-helpers";

test("reset and deactivation deny both open dashboards their next queue refresh", async ({ admin, page, browser }) => {
  const { email, password } = admin;
  const replacement = randomUUID();
  const second = await browser.newPage();
  const dashboards = [
    { tab: page, route: "/admin", refresh: "Refresh", login: "Sign in", field: "Password" },
    { tab: second, route: "/pt-br/admin", refresh: "Atualizar", login: "Entrar", field: "Senha" },
  ];
  try {
    for (const action of ["reset-password", "deactivate"] as const) {
      await Promise.all(dashboards.map(async ({ tab, route, refresh, login, field }) => {
        await tab.goto(route);
        await tab.getByLabel("E-mail", { exact: true }).fill(email);
        await tab.getByLabel(field).fill(action === "reset-password" ? password : replacement);
        await tab.getByRole("button", { name: login }).click();
        await tab.getByRole("navigation").getByText(route === "/admin" ? "Reports" : "Denúncias").click();
        await expect(tab).toHaveURL(/\/admin\/reports$/);
        await expect(tab.getByRole("button", { name: refresh })).toBeEnabled();
      }));
      if (action === "reset-password") admin.resetPassword(replacement);
      else admin.deactivate();
      await Promise.all(dashboards.map(async ({ tab, refresh, login }) => {
        const response = tab.waitForResponse((result) => result.url().endsWith("/admin/reports"));
        await tab.getByRole("button", { name: refresh }).click();
        expect((await response).status()).toBe(401);
        await expect(tab.getByRole("button", { name: login })).toBeVisible();
        await expect(tab.getByRole("button", { name: refresh })).toHaveCount(0);
      }));
    }
  } finally {
    await second.close();
  }
});
