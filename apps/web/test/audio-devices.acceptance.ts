import { expect, type Page } from "@playwright/test";
import { callTest as test } from "./call-test";
import { hears, supplyMicrophone } from "./call-helpers";
import { enter, start, visit } from "./match-helpers";

async function simulateDevices(page: Page) {
  await page.evaluate(() => {
    // Supply deterministic device names and routes while keeping real WebRTC and recording.
    const devices = navigator.mediaDevices;
    const capture = devices.getUserMedia.bind(devices);
    Object.defineProperty(devices, "enumerateDevices", { value: async () => [
      { kind: "audioinput", deviceId: "default", label: "Built-in microphone" },
      { kind: "audioinput", deviceId: "studio", label: "Studio USB" },
      { kind: "audioinput", deviceId: "missing", label: "Disconnected microphone" },
      { kind: "audiooutput", deviceId: "default", label: "Speakers" },
      { kind: "audiooutput", deviceId: "phones", label: "Headphones" },
      { kind: "audiooutput", deviceId: "blocked", label: "Blocked speaker" },
    ] });
    devices.getUserMedia = async constraints => {
      if (!constraints?.audio) return capture(constraints);
      const options = typeof constraints.audio === "object" ? constraints.audio : {};
      const id = typeof options.deviceId === "object" && "exact" in options.deviceId ? options.deviceId.exact : "";
      if (id === "missing") throw new DOMException("Unavailable", "NotFoundError");
      const stream = await capture(constraints);
      const track = stream.getAudioTracks()[0]!;
      Object.defineProperty(track, "label", { value: id === "studio" ? "Studio USB" : "Built-in microphone" });
      Object.defineProperty(track, "getConstraints", { value: () => options });
      return stream;
    };
    HTMLMediaElement.prototype.setSinkId = async function (id) {
      if (id === "blocked") throw new DOMException("Unavailable", "NotAllowedError");
      Object.defineProperty(this, "sinkId", { configurable: true, value: id });
    };
  });
}

test("switching microphone and speaker retains mute, prefers the chosen devices until Leave and recovers from failures", async ({
  page, browser, baseURL,
}, info) => {
  test.setTimeout(100_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await peer.addInitScript(() => {
      Object.defineProperty(HTMLMediaElement.prototype, "setSinkId", { configurable: true, value: undefined });
    });
    await visit(page, baseURL!, "PT", "ES", "en", "voice");
    await simulateDevices(page);
    await Promise.all([start(page), enter(peer, baseURL!, "pt-br", "ES", "PT", "voice")]);
    const active = page.locator('[data-call-stage][data-call-state="active"]');
    await expect(active).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await expect(peer.getByRole("button", { name: "Selecionar microfone" })).toBeVisible();
    await peer.getByRole("button", { name: "Selecionar alto-falante" }).click();
    await expect(peer.getByRole("menuitemradio", { name: "Padrão do sistema" })).toBeDisabled();
    await expect(peer.getByRole("menu")).toContainText("configurações de áudio do sistema");
    await peer.keyboard.press("Escape");
    const mic = page.getByRole("button", { name: "Select microphone" });
    const speaker = page.getByRole("button", { name: "Select speaker" });
    const item = (name: string) => page.getByRole("menuitemradio", { name });
    const first = await page.evaluateHandle(() => window.syntheticMic!);
    expect(await first.evaluate(track => track.getConstraints())).toMatchObject({
      noiseSuppression: false, autoGainControl: false, echoCancellation: true, channelCount: 1,
    });
    await mic.press("Enter");
    await expect(item("System default")).toBeChecked();
    await expect(page.getByRole("menu")).toContainText("Built-in microphone");
    const shots = process.env.OLLU_EVIDENCE_DIR;
    if (shots) await page.screenshot({
      animations: "disabled", path: `${shots}/microphone-menu-${info.project.name}.png`,
    });
    await item("Studio USB").click();
    await expect.poll(() => first.evaluate(track => track.readyState)).toBe("ended");
    await expect.poll(() => page.evaluate(() => window.syntheticMic?.label)).toBe("Studio USB");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await mic.click();
    await expect(item("Studio USB")).toBeChecked();
    await item("Disconnected microphone").click();
    await expect(page.getByText("Couldn’t switch microphone")).toBeVisible();
    expect(await page.evaluate(() => window.syntheticMic?.label)).toBe("Studio USB");
    await expect.poll(() => hears(peer, 440)).toBe(true);
    await page.getByRole("button", { name: "Mute microphone" }).click();
    await mic.click();
    await item("System default").click();
    expect(await page.evaluate(() => window.syntheticMic?.readyState)).toBe("ended");
    await mic.click();
    await item("Studio USB").click();
    await page.getByRole("button", { name: "Unmute microphone" }).click();
    await expect.poll(() => hears(peer, 440)).toBe(true);
    expect(await page.evaluate(() => window.syntheticMic?.label)).toBe("Studio USB");
    await page.getByRole("button", { name: "Mute sound" }).click();
    await speaker.click();
    await item("Headphones").click();
    const output = page.locator("audio");
    await expect(output).toHaveJSProperty("sinkId", "phones");
    await expect(output).toHaveJSProperty("muted", true);
    await speaker.click();
    await expect(item("Headphones")).toBeChecked();
    await item("Blocked speaker").click();
    await expect(page.getByText("Couldn’t switch speaker")).toBeVisible();
    await expect(output).toHaveJSProperty("sinkId", "phones");
    await page.getByRole("button", { name: "Unmute sound" }).click();
    await expect.poll(() => hears(page, 880)).toBe(true);
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await expect(active).toHaveCount(0);
    await expect(active).toBeVisible({ timeout: 50_000 });
    await expect(output).toHaveJSProperty("sinkId", "phones");
    await expect.poll(() => page.evaluate(() => window.syntheticMic?.label)).toBe("Studio USB");
    await speaker.click();
    await item("System default").click();
    await expect(output).toHaveJSProperty("sinkId", "");
    await page.getByRole("button", { name: "Leave", exact: true }).click();
    await expect(page.getByRole("button", { name: "Start chatting" })).toBeVisible();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ollu.call.audioinput"))).toBeNull();
  } finally {
    await peer.close();
  }
});

test("a suspended microphone can join as a listener and resume on a gesture in the same call", async ({
  page, browser, baseURL,
}) => {
  test.setTimeout(60_000);
  const peer = await browser.newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
  try {
    await supplyMicrophone(page, true);
    await supplyMicrophone(peer, false);
    await page.addInitScript(() => {
      // Reproduce a browser that leaves resume() pending until a user gesture.
      const resume = AudioContext.prototype.resume;
      AudioContext.prototype.resume = async function () {
        if (!window.syntheticMic) return resume.call(this);
        AudioContext.prototype.resume = resume;
        await this.suspend();
        await new Promise<void>(resolve => {
          this.addEventListener("statechange", () => {
            if (this.state === "running") resolve();
          });
        });
      };
    });
    await Promise.all([
      enter(page, baseURL!, "en", "LU", "DE", "voice"),
      enter(peer, baseURL!, "pt-br", "DE", "LU", "voice"),
    ]);
    const enable = page.getByRole("button", { name: "Enable call audio" });
    await expect(enable).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => hears(page, 880), { timeout: 10_000 }).toBe(true);
    expect(await hears(peer, 440)).toBe(false);
    await enable.click();
    await expect(enable).toBeHidden();
    await expect.poll(() => hears(peer, 440), { timeout: 10_000 }).toBe(true);
  } finally {
    await peer.close();
  }
});
