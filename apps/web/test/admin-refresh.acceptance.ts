import { expect } from "@playwright/test";
import { test } from "./admin-helpers";

test("an expired Administrator access cookie renews on navigation and on sign-out", async ({ admin, page, context }) => {
  const login = await context.request.post("http://127.0.0.1:3411/admin/login", {
    data: { email: admin.email, password: admin.password },
  });
  expect(login.ok()).toBe(true);
  const expire = () => context.clearCookies({ name: "ollu.admin" });
  const renewal = () => page.waitForResponse((response) => response.url().endsWith("/admin/refresh"));
  await expire();
  const initial = renewal();
  await page.goto("/admin");
  expect((await initial).ok()).toBe(true);
  const logout = page.getByRole("button", { name: "Sign out" });
  await expect(logout).toBeVisible();
  await expect(page.getByRole("button", { name: "Refresh" })).toBeEnabled();
  await expire();
  const renewed = renewal();
  await logout.click();
  expect((await renewed).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  const cookies = await context.cookies();
  expect(cookies.some(({ name }) => ["ollu.admin", "ollu.refresh"].includes(name))).toBe(false);
});

test("an idle conversation stays hidden until the Administrator explicitly resumes the review", async ({ admin, page, context }) => {
  const api = "http://127.0.0.1:3411";
  const login = await context.request.post(api + "/admin/login", {
    data: { email: admin.email, password: admin.password },
  });
  expect(login.ok()).toBe(true);
  const id = "01912345-6789-7000-8000-000000000001";
  const path = "/admin/conversations/" + id;
  let reviews = 0;
  await page.route(api + path, (route) => {
    reviews++;
    return route.fulfill({ json: {
      id, mode: "text", firstLocation: null, secondLocation: null,
      firstGuestId: "01912345-6789-7000-8000-000000000002", secondGuestId: "01912345-6789-7000-8000-000000000003",
      startedAt: Date.now() - 1000, endedAt: Date.now(), messages: [], recordings: [], reviews: [],
    } });
  });
  await page.clock.install();
  await page.goto("/en" + path);
  const log = page.getByText("Access log", { exact: true });
  await expect(log).toBeVisible();
  const before = reviews;
  await page.clock.fastForward(31 * 60_000);
  const resume = page.getByRole("button", { name: "Continue" });
  await expect(resume).toBeVisible();
  await expect(log).toHaveCount(0);
  expect(reviews).toBe(before);
  await resume.click();
  await expect(log).toBeVisible();
  expect(reviews).toBeGreaterThan(before);
});
