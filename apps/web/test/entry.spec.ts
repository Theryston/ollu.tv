import assert from "node:assert/strict";
import { expect, test } from "@playwright/test";

const suggestionPath = "/country-room/suggestion";

test("the entry screen requests the initial Country Room from the running API", async ({ page }) => {
  const [request] = await Promise.all([
    page.waitForEvent("requestfinished", {
      predicate: (candidate) =>
        candidate.method() === "GET" &&
        new URL(candidate.url()).pathname.endsWith(suggestionPath),
      timeout: 15_000,
    }),
    page.goto("/"),
  ]);

  const response = await request.response();
  assert.ok(response);
  expect(response.ok()).toBe(true);
  expect(await response.json()).toEqual({ countryRoom: "BR" });
  expect(response.headers()["cache-control"]).toBe("private, no-store");
  expect(response.headers()["access-control-allow-origin"]).toBe(new URL(page.url()).origin);
  const rooms = page.getByRole("group", { name: "Country Room" });
  await expect(rooms.getByRole("radio", { name: "Brazil" })).toBeChecked();
});

test("the entry screen shows Brazil when the Country Room request fails", async ({ page }) => {
  await page.route(`**${suggestionPath}`, (route) => route.abort("connectionrefused"));

  await Promise.all([
    page.waitForEvent(
      "requestfailed",
      (request) => new URL(request.url()).pathname.endsWith(suggestionPath),
    ),
    page.goto("/"),
  ]);

  const rooms = page.getByRole("group", { name: "Country Room" });
  await expect(rooms.getByRole("radio", { name: "Brazil" })).toBeChecked();
});
