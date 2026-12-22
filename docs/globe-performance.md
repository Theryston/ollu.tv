# Mobile globe measurement

**Target** — sustain 30 fps during movement with live updates on a physical phone. The device measurement is pending. Chromium touch emulation tests layout, input and the transition to 2D. It cannot establish a handset frame rate.

## Emulated check

On December 22, 2026, headless Chromium 161.0.8219.4 on Linux x86-64 ran the production web build at 390 × 844 CSS pixels with touch enabled and a pixel ratio of 2. This run preceded [reciprocal country choices](adr/0001-matchmaking-by-country-room.md) and used a fixture that produced 249 and 257 online across 16 countries. The globe stayed in 3D through 10.01 seconds of repeated keyboard movement with live updates. The browser delivered 594 animation callbacks. Presented frames were not measured.

The [Playwright regression](../apps/web/test/globe-performance.presence.ts) deliberately occupied the browser's main thread for 60 ms per movement step. Offscreen movement preserved full detail. Onscreen movement removed glow, then switched to 2D. The same Guest received subsequent arrivals and departures without opening another session or socket.

## Reproduce on a phone

1. Use a clean development database and the [local setup](../README.md#local-development). Run `nub run build`. In separate terminals start `NODE_ENV=development LOCAL_GEOJS=false LOCAL_TEST_ORIGINS=true PRESENCE_NAMESPACE=mobile_trial nub run --filter @ollu/api start` and `nub run --filter @ollu/web start`. Keep both listeners on loopback. The local origin fixture only runs in the API.
2. Forward device loopback ports 3000 and 3001 to the same workstation ports over USB. Open `http://127.0.0.1:3000/en` on the phone. Use its remote browser console to set `document.cookie = "ollu.origin=salvador; Path=/; SameSite=Strict"`, then reload. Choose Brazil and Video. Confirm the **You** marker and a total of one.
3. From the repository root, run this local set of 256 independent Socket.IO Guests. The Guests come from eight Brazilian cities and all select Brazil, just like the viewer in Salvador. Eight people switch between Video and Text once per second. Expect 249 or 257 online in Video, including the phone. Use Ctrl+C after the trial. Closing the sockets starts the usual 30-second grace period.

```sh
cd apps/web
node --input-type=module <<'JS'
import { io } from "socket.io-client";
const api = "http://127.0.0.1:3001";
const clients = [];
for (const origin of ["recife", "salvador", "sao-paulo", "rio", "brasilia", "manaus", "porto-alegre", "rio-branco"]) {
  for (let i = 0; i < 32; i++) {
    const session = await fetch(api + "/guest/session", { method: "POST" });
    if (!session.ok) throw new Error("Guest session failed");
    const Cookie = session.headers.get("set-cookie").split(";")[0] + "; ollu.origin=" + origin;
    const socket = io(api, { transports: ["websocket"], extraHeaders: { Cookie } });
    await socket.timeout(5000).emitWithAck("presence:resume", { countryRoom: "BR", mode: "video" });
    clients.push(socket);
  }
}
let mode = "video";
setInterval(() => {
  mode = mode === "video" ? "text" : "video";
  for (const peer of clients.slice(0, 8)) peer.emit("presence:select", { countryRoom: "BR", mode });
}, 1000);
JS
```

4. Use the phone browser's performance trace with CPU and network throttling off. Disable screencasting, keep the panel in view, and warm up for five seconds. Record 30 seconds of horizontal and vertical drags, two-finger pinches and refocusing while the total alternates. Repeat three times. Measure presented frames in the active interval divided by elapsed seconds, plus the lowest five-second average. Exclude idle gaps and separate 3D and 2D intervals. Verify that the online count and city markers keep updating after any transition.
5. Record the phone model, OS, browser and version, viewport, pixel ratio, refresh rate, battery saver setting, theme, population, duration and rates for each run. Include the time of any reduction in detail or switch to 2D. Report shortfalls and attach the traces. Clear the test cookie and close the test services when finished.
