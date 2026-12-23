# Signal globe during matchmaking

## From preview to Search

The [homepage preview](../apps/web/test/globe-preview.acceptance.ts) fills the gridded panel. The count, Country Room, Mode, coordinates and controls sit over the map. Choosing an available country updates the form. The Guest stays outside the queue until they start a Search.

Once the [entry checks](product-overview.md#matchmaking) pass, the **Start chatting** button contracts into a pulse as the same globe expands. The camera brings a distant **You** marker into view. The pulse follows the projected marker and bursts there. Reduced motion skips the transition. An immediate Match can interrupt it.

The [launch checks](../apps/web/test/launch.acceptance.ts) measure the canvas edges during expansion and check that the burst stays within one CSS pixel of the moving marker in WebGL and Canvas 2D.

### Changing the target

During **Searching** and **Waiting for someone new**, the controlling tab can click or tap another [available country](adr/0001-matchmaking-by-country-room.md#country-availability). The globe stays expanded, the camera follows the new target and the queue position and timer reset. The Guest keeps their Origin and Mode. Dragging, zooming or tapping the current country, inactive land, water or **You** preserves the Search.

The [two-Guest journey](../apps/web/test/search-globe.acceptance.ts) starts with Toronto and Austin both targeting Canada. Toronto switches to the United States before the 20-second button appears. A route to Austin shows compatible activity. The pair can form once Austin starts searching. After **Next**, both Guests automatically search again. Toronto can switch back to Canada while waiting for someone new.

The [2D journey](../apps/web/test/search-map.acceptance.ts) starts with Australia selected, changes the target to Indonesia and verifies that browser Back returns to the homepage with Indonesia selected.

## Reservation and Match

The target stays fixed from **Connecting** through **Match found**. The [reservation check](../apps/web/test/destination.acceptance.ts) holds one real acknowledgement, then sends it after cancellation to verify that the Guest remains in search.

When both Guests acknowledge, the API freezes the rounded public markers for the pair. Each Guest receives a `route` in [their presence snapshot](../packages/contracts/src/presence.ts) for the duration of the Match. The route starts at the viewer's country reference when only their country is known. A country-only destination highlights the territory, and a shared city uses one point with two rings.

The [two-instance city test](../apps/api/test/presence-city.test.ts) puts 192 other cities ahead of Salvador. The live preview omits Salvador, but the US Guest receives its marker after confirmation. An unrelated Guest receives no route, and leaving clears it. The controlling tab opens the Conversation screen as the globe focuses on the destination. A second tab can still inspect the route. The browser check transfers control and then changes the partner's Origin from Tokyo to Sydney. The compatible online total changes while the Conversation and the route still show Tokyo.

## Reproduce the visual checks

Use the [local setup](../README.md#verification) and leave `PLAYWRIGHT_BASE_URL` unset. Stop any local development server for this checkout first. Run from the repository root with the database migrated and Redis available.

```sh
out=$(mktemp -d)
OLLU_EVIDENCE_DIR="$out" PLAYWRIGHT_HTML_OPEN=never PLAYWRIGHT_HTML_OUTPUT_DIR="$out/report" \
  nub run test:browser --no-deps --workers=1 --project=desktop --project=mobile --reporter=list,html \
  globe-preview.acceptance.ts launch.acceptance.ts search-globe.acceptance.ts \
  search-map.acceptance.ts destination.acceptance.ts
echo "$out"
```

The journeys use independent Chromium contexts, local test Origins and a live API. The desktop viewport is 1440 × 900 CSS pixels. Touch emulation uses 320 × 720, with an additional 390 × 844 check that the navigation leaves the viewer marker tappable. The small round N control is the Next.js development indicator.

### Visual evidence

All 15 journeys passed on both layouts on December 22, 2026. The output directory contains the preview and destination PNGs. The HTML report under `$out/report` includes the `search-new-country` attachment for each layout. Counts can include test Guests from earlier journeys during the 30-second presence grace period.

| Moment | Desktop | Phone |
| --- | --- | --- |
| Homepage at 300% zoom | [Salvador](matchmaking-globe/preview-desktop-300.webp) | [Salvador](matchmaking-globe/preview-mobile-300.webp) |
| New Search after choosing the United States | [Toronto to Austin in Voice](matchmaking-globe/search-new-country-desktop.webp) | [Toronto to Austin in Video](matchmaking-globe/search-new-country-mobile.webp) |
| Reservation before a reply | [Portugal](matchmaking-globe/reservation-desktop.webp) | [Portugal](matchmaking-globe/reservation-mobile.webp) |
| Delayed confirmation after retry | [Salvador to Lisbon](matchmaking-globe/route-desktop.webp) | [Salvador to Lisbon](matchmaking-globe/route-mobile.webp) |
| Shared city with two rings | [Recife](matchmaking-globe/shared-city-desktop.webp) | [Recife](matchmaking-globe/shared-city-mobile.webp) |
| Distant viewer behind the horizon | [Tokyo](matchmaking-globe/horizon-desktop.webp) | [Tokyo](matchmaking-globe/horizon-mobile.webp) |
| Country-only result after context loss | [Canada](matchmaking-globe/country-map-desktop.webp) | [Canada](matchmaking-globe/country-map-mobile.webp) |
| Confirmed city after automatic switch to 2D | [Lima](matchmaking-globe/adaptive-desktop.webp) | [Lima](matchmaking-globe/adaptive-mobile.webp) |

## Motion on an emulated phone

These measurements predate the full-panel preview and the change to make the pulse follow the viewer. Use the commands below for fresh measurements of the current build.

On December 22, 2026, headless Chromium 161.0.8219.4 ran the development build on Linux x86-64, AMD Ryzen 7 5700X. Chromium emulated touch at 320 × 720 CSS pixels, device pixel ratio 1. WebGL 2 used ANGLE, Vulkan 1.3.0 and the SwiftShader software renderer. The second run deliberately lost its WebGL context before Start to exercise Canvas 2D. Each run had two independent Guests, light theme, full motion, one worker, no tracing and no deliberate throttling. The renderer stayed unchanged across all three phases of each run.

| Phase | WebGL 2 changes / elapsed | WebGL 2 fps | Canvas 2D changes / elapsed | Canvas 2D fps |
| --- | ---: | ---: | ---: | ---: |
| Expand to full screen | 32 / 966.6 ms | 33.1 | 46 / 966.7 ms | 47.6 |
| Follow activity | 179 / 3016.6 ms | 59.3 | 178 / 3016.6 ms | 59.0 |
| Center the match | 40 / 699.9 ms | 57.2 | 40 / 700.0 ms | 57.1 |

The [sampler](../apps/web/test/measure-motion.ts) reads the live layout on each animation frame. It measures the map height during expansion, the Lisbon viewer's on-screen position during three seconds of tracking, then the confirmed Luanda marker as the camera returns from three manual rotations. It counts changed positions between the first and last distinct samples, divided by elapsed browser time. This includes pauses between changes. It excludes idle time before the first sample and after the final change, along with the network wait for a match. The two runs exceeded the 30 fps target for each phase. These short samples measure visible geometry updates. They cannot establish how many frames reached a phone display.

Run the two samples separately with the evidence directory unset.

```sh
OLLU_MEASURE_MOTION=globe nub run test:browser --no-deps --workers=1 --project=mobile destination.acceptance.ts --grep 'sample visible'
OLLU_MEASURE_MOTION=map nub run test:browser --no-deps --workers=1 --project=mobile destination.acceptance.ts --grep 'sample visible'
```

A separate adaptive-detail test adds 60 ms of competing browser work to each manual movement while matched. The point loses its glow, then the map switches to 2D. The test checks the city, total, Next and Leave, a single Start and the other Guest's departure notice. That deliberate slowdown is excluded from the frame-rate samples.

## Physical devices

No physical handset was measured. For hardware validation, follow the [phone setup](globe-performance.md#reproduce-on-a-phone), use two independent browsers with Lisbon targeting Angola and Luanda targeting Portugal in Text, and record presented frames on the phone for the same three phases separately. Run both renderers and record the model, OS, browser, pixel ratio, refresh rate and any thermal or battery limits.
