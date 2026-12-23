import { expect } from "@playwright/test";
import { test } from "./country-selector";

test("a separate browser can simulate online activity, queued partners, Next and cleanup", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(75_000);
  const mobile = info.project.name === "mobile";
  const controller = await browser.newPage({
    viewport: page.viewportSize(), isMobile: mobile, hasTouch: mobile,
    reducedMotion: "reduce", colorScheme: mobile ? "dark" : "light",
  });
  try {
    await Promise.all([controller, page].map(async (client) => {
      await client.context().addCookies([{
        name: "ollu.origin", value: mobile ? "lima" : "bogota", url: baseURL!,
      }]);
      await client.addInitScript(() => {
        localStorage.setItem("ollu.country-room", "BR");
        localStorage.setItem("ollu.mode", "voice");
        navigator.mediaDevices.getUserMedia = async () => {
          sessionStorage.setItem("device-requested", "yes");
          throw new DOMException("Permission denied", "NotAllowedError");
        };
      });
      await client.goto(new URL(mobile ? "/pt-br" : "/en", baseURL).href);
      await expect(client.getByRole("status", { name: /Online now|Online agora/ })).toContainText("online");
    }));
    await controller.getByRole("button", { name: /Simulate presence|Simular presença/ }).click();
    const dialog = controller.getByRole("dialog");
    const online = dialog.getByRole("radio", { name: /Online only|Apenas online/ });
    await expect(online).toBeChecked();
    const add = async (city: string, count: number) => {
      await dialog.getByRole("combobox", { name: /Visitor city|Cidade dos visitantes/ }).click();
      await controller.getByRole("option", { name: city + " · BR", exact: true }).click();
      await dialog.getByRole("button", { name: /^Add$|^Adicionar$/ }).click();
      await expect(dialog).toContainText(new RegExp(count + " (simulated visitors?|visitantes? simulados?)"));
    };
    await add("Salvador", 1);
    await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toHaveText("2 online");
    await page.getByRole("button", { name: /Start chatting|Começar a conversar/ }).click();
    await page.getByRole("checkbox", { name: /18/ }).check();
    await page.getByRole("button", { name: /Continue|Continuar/ }).click();
    await expect(page.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();

    const queued = dialog.getByRole("radio", { name: /In queue|Na fila/ });
    if (mobile) await queued.tap();
    else {
      await online.focus();
      await controller.keyboard.down("ArrowRight");
      await expect(queued).toBeFocused();
      await controller.keyboard.up("ArrowRight");
    }
    await expect(queued).toBeChecked();
    await add("Recife", 2);
    await expect(page.getByText(/^Simulated visitor$|^Visitante simulado$/)).toBeVisible();
    await expect(page.getByText(/^Recife, Bra[sz]il$/)).toBeVisible();
    await add("Manaus", 3);
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await controller.screenshot({ path: `${shots}/simulator-${info.project.name}.png` });

    const next = page.getByRole("button", { name: /^Next$|^Próximo$/ });
    await next.click();
    await expect(page.getByText(/^Manaus, Bra[sz]il$/)).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/simulated-match-${info.project.name}.png` });
    await next.click();
    await expect(page.getByRole("heading", { name: /Waiting for someone new|Aguardando alguém novo/ })).toBeVisible();
    await expect(page.getByText(/^Recife, Bra[sz]il$/)).toBeVisible({ timeout: 20_000 });
    expect(await page.evaluate(() => sessionStorage.getItem("device-requested"))).toBeNull();
    await dialog.getByRole("button", { name: /Remove all|Remover todos/ }).click();
    await expect(page.getByRole("heading", { name: /Searching|Buscando/ })).toBeVisible();
    await expect(page.getByRole("status", { name: /Online now|Online agora/ })).toContainText("1 online");
  } finally {
    await controller.close();
  }
});
