import { expect, test as base, type Page } from "@playwright/test";
import { io, type Socket } from "socket.io-client";

export function countrySelector(page: Page) {
  return page.getByRole("combobox", { name: /Other person’s country|País da outra pessoa/ });
}

export async function chooseCountry(page: Page, name: string) {
  const trigger = countrySelector(page);
  const option = page.getByRole("option", { name, exact: true });
  if (await page.evaluate(() => navigator.maxTouchPoints > 0)) {
    await trigger.tap();
    await option.tap();
  } else {
    await trigger.click();
    await option.click();
  }
  await expect(trigger).toContainText(name);
}

// Keep the two fixture countries selectable without joining the BR and US
// previews whose exact counts the tests check. Only use the local test API.
export const test = base.extend<object, { onlineOrigins: void }>({
  onlineOrigins: [async ({}, runTests) => {
    if (process.env.PLAYWRIGHT_BASE_URL) return runTests();
    const api = "http://127.0.0.1:3411";
    const sockets: Socket[] = [];
    try {
      for (const origin of ["BR", "US"]) {
        const response = await fetch(api + "/guest/session", { method: "POST" });
        const session = response.headers.get("set-cookie")?.split(";")[0];
        if (!response.ok || !session) throw new Error("Could not establish the test Guest session");
        const socket = io(api, {
          transports: ["websocket"],
          extraHeaders: { Cookie: `${session}; ollu.origin=${origin}` },
        });
        sockets.push(socket);
        await socket.timeout(5_000).emitWithAck("presence:resume", { countryRoom: "NZ", mode: "text" });
      }
      await runTests();
    } finally {
      for (const socket of sockets) socket.disconnect();
    }
  }, { scope: "worker", auto: true }],
});
