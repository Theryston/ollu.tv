# Ollu.tv Web Design

Signal, the selected homepage concept, is the visual reference for the web app. It pairs neutral surfaces and fine borders with green accents. The homepage leads with the entry panel so visitors can choose a Country Room and a Mode as soon as they understand what Ollu.tv does.

Use this document for visual and interaction decisions. Product behavior and terminology live in the [product overview](../../docs/product-overview.md) and [glossary](../../GLOSSARY.md).

## Visual foundations

### Color

Use colors by role so components adapt to the System, Light, and Dark preferences. Light uses a deep green on off-white surfaces. Dark uses lime on graphite surfaces.

| Role | Light value | Dark value | Use |
| --- | --- | --- | --- |
| Background | `#F7F8F5` | `#0C0D10` | Page canvas |
| Surface | `#FFFFFF` | `#15171D` | Panels and dialogs |
| Raised surface | `#F0F2ED` | `#171A20` | Panel headers and muted surfaces |
| Foreground | `#1A2218` | `#F5F6F7` | Headings, body text, and control labels |
| Muted foreground | `#536052` | `#A0A6B2` | Descriptions and supporting labels |
| Divider | `#E2E7DF` | `#2B2E36` | Decorative separators |
| Panel border | `#D7DED3` | `#363A44` | Container outlines |
| Input border | `#778371` | `#626B7A` | Control outlines |
| Primary | `#3F6212` | `#C8F983` | Primary actions and small selection highlights |
| Primary foreground | `#FFFFFF` | `#12190A` | Text on primary buttons |
| Selected surface | `#EAF4DE` | `#202921` | Selected Country Room and Mode options |
| Selected foreground | `#263B1C` | `#F5F6F7` | Text on selected options |
| Selected border | `#5D793D` | `#7D9F60` | Outline of a selected option |
| Focus ring | `#4D721F` | `#B9F36D` | Visible keyboard focus |
| Destructive | `#B42330` | `#F28B90` | Destructive actions and error emphasis |
| Destructive foreground | `#FFFFFF` | `#261013` | Text on destructive buttons |

Keep large surfaces neutral. Use the primary color for the next action and selection indicators. Pair error and destructive colors with explicit text. Check control boundaries, selected states, and focus against their actual backgrounds.

### Typography

Use Geist for interface copy and a system monospace for short room codes and diagram annotations. Use sentence case for headings, labels, and buttons. Start body copy at 15–17 px and control labels at 13–14 px. Reserve the large display scale for the homepage headline. Signal uses a fluid 49–92 px headline on wide layouts and 41–66 px on compact layouts. Let translated headlines wrap naturally.

### Shape and spacing

Use thin borders, compact controls, and generous space around major sections. Use about 6 px of corner radius for buttons and options, 8 px for supporting panels, and 12 px for the entry panel. Start with 4, 8, 12, 16, 24, and 32 px for component spacing. Separate adjacent panel regions with a single divider.

## Homepage

1. **Header.** Keep the wordmark on the left and the Interface Language control in reach. Secondary navigation can move out of the compact header when its destinations remain available on the page.
2. **Introduction.** Center a short headline and one supporting sentence. Explain that people choose where they want to meet someone for a one-to-one conversation over text, voice, or video.
3. **Entry panel.** Put the Country Room selector first, then the Mode selector, then the full-width **Start chatting** button. Keep Guest access and the 18+ requirement visible near the panel heading.
4. **Room preview.** Fill the entire gridded panel with the interactive map at every zoom level. Overlay the online count, Country Room, Mode, coordinates and navigation. Keep gestures available through the labels and keep markers clear of the controls. Frame the selected Country Room at 150% on entry, room changes and reset. Zoom out just enough to keep the visitor's origin visible near the edge of the globe when needed. Preserve manual exploration during presence updates. Use fine curved grid lines, translucent green land and a stronger tint for the selected country. The mouse wheel zooms over the map. Drag with one finger in any direction to rotate, or pinch with two fingers to zoom. Keep the page steady during both gestures. Dragging, zooming and returning to the selected country leave the form unchanged. Display activity only when backed by service data.
5. **Supporting information.** Use a compact strip below the panel for how Country Rooms work, Guest access, and leaving or reporting a Conversation. Keep safety information reachable from the footer.

Keep the online count on the left of the globe header and the Country Room and Mode on the right. Include the viewer once and count only [compatible Guests](../../docs/adr/0001-matchmaking-by-country-room.md) from the selected country who chose the viewer's country and the same Mode. When the viewer's origin is unknown, show aggregate activity for the selected Country Room and Mode without a viewer marker or arc.

Highlight [available countries](../../docs/adr/0001-matchmaking-by-country-room.md#country-availability) on both the globe and 2D map. A click or tap on active land selects that country in the form and moves the camera there. Keep the current selection on inactive land, water, the viewer's own marker, drags and pinches. Preserve the Mode and Origin when switching countries.

The **You** marker represents the viewer's entire city. Hovering or tapping it shows only **You**. Visitors in other cities see the count of compatible Guests there. Separate nearby markers enough to tap each one. The **Safety** dialog explains that IP estimates can be inaccurate and public even for a single visitor. In local development, keep simulation controls below the entry panel.

Draw one arc from the viewer to a different visible city with compatible Guests. When the viewer is on the far side of the globe, draw the visible part of the arc from the horizon and keep the viewer's marker hidden. Keep the arc on a single eligible city or cycle through several every 1.8 seconds. Retract the line to the origin before drawing the next route. With no eligible city, hide the arc. When targeting another country, show its total when it differs from the destination count, including a plain zero when nobody there is compatible.

### Responsive layout

| Layout | Behavior |
| --- | --- |
| Wide | Center the page in a container up to 1160 px wide with roughly 40 px side gutters when space permits. Place the form on the left and the illustration on the right under a shared panel header. |
| Compact | Use about 18 px side gutters. Stack the form above the illustration so the primary action comes first. Stack the supporting information in a single column. |

Start the compact layout around 760 px and adjust where the content needs more room. At 320 px, both languages must fit without horizontal scrolling or clipped controls. Let option groups wrap or stack when their labels need the space.

## Matchmaking

Expand the same globe to full screen as **Start chatting** sends a green pulse to the viewer's marker. Bring a distant Origin into view for the pulse, follow the projected marker through the burst, then track the target. Only show a burst when the marker is visible. Start searching in parallel. A confirmed result can interrupt the transition. Use direct transitions for reduced motion and keep the same controls and states on the 2D map.

- **Searching** and **Waiting for someone new** show the Country Room, Mode, compatible online total and elapsed time. Follow one illustrative route through compatible city activity. When there is no destination city, pulse at the available Origin and sweep the selected country. Dragging or zooming pauses tracking. The controlling Guest can click or tap a different available country at any time to restart the search there in the same Mode. Keep the globe expanded and follow the new target. **Return to search** and confirmation also resume tracking.
- **Connecting** concentrates the pulse on the chosen country. Keep **Cancel** available until both tabs respond.
- **Match found** focuses the confirmed destination. Keep the route and city ring in place, using the horizon for distant routes. Show one marker with two rings and **In your city** for a shared city. Highlight the territory if only the country is available. Omit coordinates and distance. Update the tab title and keep **Next** and **Leave** within thumb reach.

See the [desktop and mobile examples](../../docs/matchmaking-globe.md) and [queue rules](../../docs/adr/0001-matchmaking-by-country-room.md#queue-order).

## Conversation screens

Reveal the Conversation from the confirmed destination. Keep the logo visible and ask for confirmation when a Guest uses it to leave. The **Leave** button exits directly.

Text keeps the chat open. In Voice and Video, show the chat alongside the call on wide screens. Start with the chat closed on phones and use a single toggle in the call controls. Animate the panel and call frame together, skipping motion when requested. Keep the controls reachable while the panel is open.

While the on-screen keyboard is open, keep the composer just above it and hide the bottom action bar. Restore the bar when the keyboard retracts. Use the caret and the composer border to show focus without outlining the text area.

Show regular photos and videos inside message bubbles. Use the same [video player](src/features/conversation/attachment-video.tsx) in chat and in the View-once dialog. Keep play and pause on the picture, with a seek bar, elapsed time, duration, mute and fullscreen controls below it. Keep the controls visible in fullscreen. The exit button, Escape and browser exit return to the same player at its current position. Leave the View-once dialog open throughout the transition.

For View-once Media, put a labeled action over a heavily blurred preview. Open the original in a dialog only on request. Once the first frame is visible, ask before closing and focus the option to keep viewing. After confirmation, replace the preview with an opened label.

In Voice and Video, show elapsed call time without a recording badge or status label. Keep the disclosure in the entry prompt and **Safety**. Give the microphone and speaker separate arrows for device selection. Opening a menu or changing a device must preserve mute. Mark the current choice, include **System default** and direct Guests to system settings when the browser cannot select an output.

In Video, keep the self view inside the other person's frame. Snap it to the nearest corner after dragging and keep that corner when the frame resizes. Support taps and arrow keys. Move the timer and location out of its way.

## Entry and moderation dialogs

On **Start chatting**, keep the homepage visible while the server checks access. Show an active Ban before the age prompt or globe expansion. State the local end date and time or indefinite duration. Use one primary action, **Appeal ban**, followed by a secondary **Back to homepage**. When the note field is open, **Send appeal** becomes primary. After submission, replace the form with a receipt. Keep the return action secondary. Apply the same hierarchy in both themes and at 320 px.

For an unknown Origin, show retry guidance near Start. When the development simulator is available, **Set test location** opens **My location**. Explain recognition and how to clear the browser key in **Safety**.

The [Report dialog](../../docs/product-overview.md#reporting-a-conversation) starts with a Conversation picker. Keep call controls accessible and show that the call continues. During Search, explain the lost queue position and offer to resume after closing. Preserve the chosen Conversation and comment through interruptions and failed submissions.

## Administrator dashboard

Use a separate sign-in page. After sign-in, keep the wordmark, **Visitors**, **Reports**, **Appeals**, theme, language and sign-out in a shared header. Mark the current section. On compact screens, move navigation to a second row and keep its text labels visible.

Open the visitor directory by default. Keep ID search and Ban status visible. Group [advanced filters](../../docs/product-overview.md#visitor-filters) in a scrollable dialog with reset and apply actions. Show the applied count on the trigger and individually removable filters above the results. Disable the call duration field for Text.

Give visitor profiles, Report details, Conversation History and Ban management separate URLs. Link an Appeal directly to the visitor profile. Show Ban status and expiry on the profile. Warn Administrators about logged access before opening private history. Keep the reason and expiry controls on the Ban management page.

## Loading states

Use [skeletons](src/components/ui/skeleton.tsx) shaped like the pending content for dashboard lists, statistics, detail pages, reports, chat and media. Preserve button size during entry and form submissions. Keep a localized status available to screen readers and respect reduced motion. Show explicit empty, failure and retry states once the request settles. Preserve the globe and matchmaking animations and meaningful progress indicators such as upload percentages.

## Interaction patterns

| Pattern | Guidance |
| --- | --- |
| Primary action | Pair the theme's primary color and primary foreground for the next step. Keep the label visible when adding an icon. |
| Country Room | Use a compact shadcn/ui Select with a visible label, localized country names sorted by Interface Language, and two-letter codes in monospace. Offer only active countries. Keep a saved or suggested country visible with **0 online** if it becomes inactive. Disable the menu when there are no choices. |
| Mode | Use a single-choice radio group with a visible label, keyboard navigation and a clear selected state. Changing Mode preserves the Country Room. |
| Entry confirmation | After access is granted, show the selected Country Room and Mode, the 18+ check and the recording disclosure. Preserve selections on dismissal. Skip the prompt in every Mode once the server confirms the declaration. Keep the disclosure in **Safety**. See the [age assurance scope](../../docs/product-overview.md#before-testing-with-real-participants) and [recording ADR](../../docs/adr/0002-conversation-history-for-moderation.md). |
| Feedback | Put validation and retry feedback next to the affected control or action. Use a short state label and make the next available action clear. |
| Dialogs | Give each dialog a heading and an explicit way to close it. Move focus into the dialog when it opens and return it to the trigger when it closes. |

## Accessibility and localization

- Give interactive controls a visible focus indicator and prefer touch targets of at least 44 × 44 px on compact layouts.
- Use text, shape, or an indicator alongside color for selection, errors, and status. Keep decorative grids and glow out of the text and control surfaces.
- Keep page copy, form labels, accessible names, and feedback in English and Brazilian Portuguese. Test both languages with keyboard navigation and at narrow widths.
- Respect reduced-motion preferences. Change the globe focus immediately and keep manual controls available. Keep page scrolling and browser zoom available outside the map surface.

## Implementation

Map the palette to the existing semantic theme variables in [the web stylesheet](src/app/globals.css). Reuse the web app's shared UI primitives, locale routes, and theme provider. A saved Country Room choice takes precedence over the [suggestion](src/features/country-room/suggestion.ts). When displaying IPinfo-backed suggestions, include [country data attribution](../../README.md#country-room-suggestions).

The [local Earth texture](public/maps/earth.png) uses [Natural Earth 1:50m map units, v5.1.2](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_50m_admin_0_map_units.geojson) under [Natural Earth's public domain terms](https://www.naturalearthdata.com/about/terms-of-use/). The 3328 × 1664 equirectangular image encodes land in red and boundaries in green. Blue stores the one-based index in the sorted list of 249 ISO 3166-1 alpha-2 codes. Zero is neutral. Both renderers use these IDs to highlight and select countries. If WebGL cannot start or loses its context, keep the same orthographic view, zoom, controls and live activity on the Canvas 2D map.

To [regenerate the texture](scripts/generate-earth.mjs), install Node.js, librsvg (`rsvg-convert`) and ImageMagick (`magick`). Run this from the repository root with the downloaded GeoJSON file.

```sh
node apps/web/scripts/generate-earth.mjs /path/to/ne_50m_admin_0_map_units.geojson
```

Both projections use the same approximate city markers. Keep one [country point](src/features/home/globe/country-points.json) per country for country-only estimates and activity beyond the city limit. These references never serve as arc destinations. The coordinates are longitude and latitude pairs sampled inside Natural Earth map units, using the same 1:50m data and [1:10m v5.1.1](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_map_units.zip) for small territories and boundary checks.

The globe targets [30 fps during movement](../../docs/globe-performance.md). Draw up to 192 markers plus the viewer, or 96 plus the viewer below 470 px of map width. If visible camera movement falls below the target for 1.2 seconds, reduce pixel density, remove point glow and keep up to 12 cities in the selected country and one marker per other country. A second slow interval switches to Canvas 2D. Preserve the viewer's marker, location and group totals, camera and controls throughout.
