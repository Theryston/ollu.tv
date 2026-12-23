# Local Conversation checks

Two independent Chromium contexts enter the real queue with reciprocal country choices and the same Mode. Each receives a separate Guest cookie, confirms the 18+ declaration and acknowledges the Reservation. Calls use the local LiveKit server, Egress and private MinIO bucket. The inputs are synthetic Web Audio tones and moving canvas bars. The tests use local Origins and test files throughout.

## Reproduce the journeys

Use the [local setup](../README.md#local-development) on Linux with Docker Compose, the pinned Node and Nub versions, FFmpeg and FFprobe. Start from a dedicated test checkout and database. Keep the development media settings in the [API example](../apps/api/.env.example). Stop any Next.js process in the test checkout and leave ports 3410 and 3411 free. The database tests create synthetic records and the browser access test archives one of its own Guests.

Run from the repository root. For the HTTPS step, install OpenSSL 3 and NSS `certutil`. On Ubuntu, [CI](../.github/workflows/check.yml) uses `sudo apt-get install -y ffmpeg openssl libnss3-tools`. The Chromium installation includes the full browser used by the background-tab check.

```sh
unset PLAYWRIGHT_BASE_URL
nub install --frozen-lockfile
nub run --filter @ollu/web install:browser
nub run db:up
nub run media:up
nub run check
export OLLU_EVIDENCE_DIR=$(mktemp -d)
nub run test:browser
nub run test:phone
echo "$OLLU_EVIDENCE_DIR"
```

For an isolated database and Redis that are already running, replace `nub run db:up` with the following commands. Use an empty `ollu` database on loopback with no URL query parameters.

```sh
export PLAYWRIGHT_DATABASE_URL="$DATABASE_URL"
export PLAYWRIGHT_REDIS_URL="$REDIS_URL"
nub run db:migrate
```

If the recording template was already running before an update, [recreate the template and Egress together](local-recording.md#run-the-checks) while the recorder is idle. The template server loads the recorder script when it starts.

The browser suite runs exact presence counts, desktop and then mobile. Each test that can open a call [takes a session lock](../apps/api/test/recorded-call.ts) on the local PostgreSQL server. After both browser contexts close, the fixture waits for the API to finalize recording attempts and for Egress to idle. Avoid running separate suites or [recorder-only checks](local-recording.md) against the same media services at the same time. Independent databases have independent locks. A recorder that stays busy for 35 seconds fails the test. One stale entry in the local service remained in `STARTING` for more than 55 minutes after its room disappeared. The fixture excludes only starting entries with no matching room and no update in the five minutes preceding the check. It leaves unrelated jobs alone.

The browser screenshots go to `$OLLU_EVIDENCE_DIR`. Downloaded private objects and additional Playwright artifacts go under `apps/web/test-results/`. The phone check writes to the `phone/` subdirectory. Copy results to a private location before starting another browser suite. The local media volume retains stored objects across restarts.

## What the tests verify

| Journey | Observable checks |
| --- | --- |
| [Match](../apps/web/test/match.acceptance.ts) and [simulation](../apps/web/test/simulation.acceptance.ts) | Both real Guests acknowledge before entering a Conversation. Canceled Reservations, mismatched Modes, one-sided targets, simulated partners and previews stay out of real communication. Only a real Conversation enables its Report control. |
| [Chat](../apps/web/test/chat.acceptance.ts) and [background tabs](../apps/web/test/background-chat.acceptance.ts) | Text works without devices. Chat remains available during Voice and Video setup. The tests exercise emoji, line breaks, the 2,000-character limit, retries, ordering, saved, delivered and read indicators, foreground visibility, silent unread counts and delayed sends across Next. |
| [Attachments](../apps/web/test/attachments.acceptance.ts) | Both Guests see regular photos and play regular videos in chat. A View-once preview uses a blurred 4 × 4 image without requesting the original. Check the save and drag controls, pause video on dismissal, and exercise Escape, the close button and the backdrop. Canceling the confirmation keeps the same file, and confirming replaces the preview with the opened label. |
| [Fullscreen playback](../apps/web/test/attachments.acceptance.ts) | Expand and restore the same video in chat and in the View-once dialog. Test the player button, browser exit and Escape with native fullscreen unavailable. Check playback position, mute and the number of media requests. A message covered by the fullscreen player stays delivered until it becomes visible in chat. |
| [Media formats](../apps/api/test/chat-media.test.ts) | Check GIF, AVIF, animated WebP and QuickTime conversion. The browser journey sends an SVG as a raster image and a QuickTime file without a specific MIME type. |
| [View-once access](../apps/api/test/attachments.test.ts) | Concurrent requests across two API instances exercise exclusivity. A failed decode or a cancellation after the API prepares the opening can retry. Drop the preparation and display replies and confirm that the same opening reconciles without another download. If both outgoing display requests are lost, a prepared opening stays unavailable after transfer and expiry. Only the preparing controller can cancel before display within 30 seconds. If cancellation cannot reach the server in time, the recipient may lose that opening. Reading a message does not spend an opening. |
| [Voice](../apps/web/test/voice-controls.acceptance.ts) and [Video](../apps/web/test/camera.acceptance.ts) | Received tones, speech animation, moving bars, late and denied permissions, device retry, mute, playback silence, camera switching, self-view positioning and choices through a new Match and return home. |
| [Audio devices](../apps/web/test/audio-devices.acceptance.ts) | Simulate device names and output selection. Check microphone changes with a received tone, routing while muted, failed switches, system defaults and the fallback for browsers without speaker selection. Check that **Next** retains choices and **Leave** resets them. Suspend the outgoing audio context, verify the Guest can listen and resume the microphone with a gesture. |
| [Recorder failure](../apps/web/test/recording-recovery.acceptance.ts) and [Video interruption](../apps/web/test/video.acceptance.ts) | Withhold readiness for one room. Chat works while the call waits. After 30 seconds, recovering the Match and handing control to another tab still require manual retry. A real mid-call Egress stop releases capture, pauses elapsed time and preserves the original Conversation across separate recording segments. After recovery or transfer, verify one private 720p Video file with the combined duration and both audio sources, while retaining the original portions for inspection. |
| [Match recovery](../apps/web/test/call-recovery.acceptance.ts), [tab transfer](../apps/web/test/transfer.acceptance.ts) and [access loss](../apps/web/test/match-access.acceptance.ts) | Reconnect within 15 seconds and separately let the deadline expire. Retain history and the editable draft without replaying it. Verify one controller at a time, old room retirement, rejected stale uploads, capture release and [automatic Search, rejection and cancellation](../apps/web/test/match-recovery.acceptance.ts). Search recovery has its own 30-second window. |

## Reporting and access checks

- [Home](../apps/web/test/reports.acceptance.ts) covers both languages, optional city, required reason, a lost response and one queue entry per participant. [Search](../apps/web/test/search-report.acceptance.ts) checks cancellation, expiry and optional return at the back of the queue.
- [Active reporting](../apps/web/test/active-report.acceptance.ts) exercises repeat partners, departure during editing, failed submission and retry. The [Voice](../apps/web/test/voice.acceptance.ts) and [Video](../apps/web/test/video.acceptance.ts) checks use playback and camera controls inside the dialog.
- [API submission](../apps/api/test/reports.test.ts) checks participation, deadlines and concurrent retries. [Exclusion](../apps/api/test/report-exclusion.test.ts) checks new Matches across workers.
- [Administrator access](../apps/api/test/admin.test.ts) and [revocation](../apps/web/test/admin-revocation.acceptance.ts) exercise protected access and session loss. [Search signals](../apps/web/test/signals.acceptance.ts) and [queue flags](../apps/api/test/report-flags.test.ts) cover unavailable and shared signals. Check retry guidance and recovery for [Guests](../apps/web/test/rate-limits.acceptance.ts) and [Administrators](../apps/web/test/sign-in-limit.acceptance.ts).

The desktop and mobile runs write `report-*`, `resume-*` and `queue-*` screenshots to `$OLLU_EVIDENCE_DIR`. Use a dedicated synthetic database because the queue can show other Reports from the same installation.

## Synthetic evidence

| Interaction | Desktop, 1440 × 900 | Touch emulation, 320 × 720 |
| --- | --- | --- |
| Text, View-once Media | [Blurred photo](conversation-acceptance/text-desktop.png) | [Blurred photo](conversation-acceptance/text-mobile.png) |
| Text, regular attachments | [Photo in chat](conversation-acceptance/inline-photo-desktop.png) | [Video in chat](conversation-acceptance/inline-video-mobile.png) |
| Fullscreen video | [Regular attachment](conversation-acceptance/inline-fullscreen-desktop.png) | [View-once attachment](conversation-acceptance/once-fullscreen-mobile.png) |
| Closing a View-once attachment | [Photo confirmation](conversation-acceptance/confirm-desktop.png) | [Video confirmation](conversation-acceptance/confirm-mobile.png) |
| Voice, audio device selection | [Microphone menu](conversation-acceptance/microphone-menu-desktop.png) | [Microphone menu](conversation-acceptance/microphone-menu-mobile.png) |
| Voice, Brazilian Portuguese dark theme | [Chat during call recovery](conversation-acceptance/voice-desktop.png) | [Chat during call recovery](conversation-acceptance/voice-mobile.png) |
| Video | [Two cameras with chat](conversation-acceptance/video-desktop.png) | [Reconnecting](conversation-acceptance/reconnecting-mobile.png) and [resumed](conversation-acceptance/resumed-mobile.png) |

The [keyboard test](../apps/web/test/chat.acceptance.ts) shrinks and pans the visual viewport in Text, Voice and Video. It also resizes the whole layout with the input focused, as requested by `interactive-widget=resizes-content`. Check the gap below the composer, send a message and verify the controls return on dismissal. The [visible portion of the Text screen](conversation-acceptance/keyboard-text.png) shows the simulated space above the keyboard. Verify the system keyboard separately on a physical phone. For [Android over USB](../README.md#open-the-development-build-on-another-device), test with Chrome's bottom toolbar visible before tapping the composer.

Rotate each emulated phone to 720 × 320 during a recorded call. The outgoing message in [English](conversation-acceptance/phone-landscape-en.png) and the incoming message in [Brazilian Portuguese](conversation-acceptance/phone-landscape-pt.png) both fit above the composer. The tests require the full text to be in the viewport.

## Android over USB

These checks used Chrome on a physical Android phone connected over USB.

- **Keyboard.** With Chrome's bottom toolbar enabled, the browser reported 382 CSS pixels of visible height for a 438 CSS pixel opening above the keyboard. With layout resizing enabled the Conversation occupied all 438 CSS pixels and the globe was no longer visible between the composer and the keyboard.
- **Fullscreen playback.** An isolated View-once dialog loaded a synthetic video once. Both the player button and Android Back returned to the open dialog with playback continuing. The close button and a tap outside the dialog each prompted for confirmation. Choosing **Keep viewing** retained the same video.
- **Calls.** A separate test used two synthetic moving patterns and tones. Both Chrome clients rendered their partner’s pattern in Video and both audio clocks advanced in Voice and Video. These checks do not measure physical microphone quality.

## Recording inspection

The [download helper](../apps/api/test/recorded-call.ts) selects recent recordings for the two synthetic identities, checks anonymous HTTP 403 on the exact object and downloads it with the authenticated local S3 client. The [inspector](../packages/media-test/inspect.ts) decodes audio into 20 ms windows. Each continuous source starts with a 400 ms marker at 1,200 or 1,600 Hz and then plays 440 or 880 Hz. The checks require at least 360 ms of each opening and 1,500 ms of each sustained tone. They also report the largest missing interval between detected windows for each continuous sender and fail above 500 ms. Intentional silence has separate checks.

Voice requires Opus. Video requires H.264 at 1280 × 720 with AAC. The first colored frames in the two halves must be yellow and cyan. At least eight frames of each marker and 45 paired red and blue frames must survive. The [Video journey](../apps/web/test/video.acceptance.ts) also samples a 64 × 36 grid twice per second across the composite for unexpected overlays while both moving bars are present.

### Camera startup and interruption

The first authorized call sync can create the LiveKit room and return receive-only credentials. The browser requests a fresh sync on connection and track publication. The recording template reports readiness as each track meets the playback criteria and continues its 250 ms heartbeat. Check that both Guests can use chat during startup and that the first transmitted markers still reach the recording.

One local comparison measured time from releasing the second Match acknowledgment to the first colored frame in each remote player. After restarting Egress, the two browsers took 17.88 and 17.93 seconds before the change and 16.19 and 16.27 seconds afterward. The next Video call took 7.21 and 7.47 seconds before the change and 7.24 and 7.10 seconds afterward. Egress startup accounted for most of the cold wait. These are individual observations on the development machine, with synthetic devices.

An initial mobile recording contained seven frames of one opening marker. Waiting for 12 advancing placeholder frames at the recorder improved startup, but one resumed recording still contained seven. A synthetic WebRTC probe measured 29–30 frames per second on the black track and a 117 ms jump in received RTP timestamps at a track replacement.

The [camera publisher](../apps/web/src/features/conversation/camera.ts) now keeps the same outgoing canvas, clock and track SID. During setup the canvas sends black frames. The local preview uses the camera directly. Once the API releases that exact SID, the publisher draws from the input at its native aspect ratio. The [synthetic camera](../apps/web/test/video-helpers.ts) starts its 400 ms marker on the first draw into an outgoing stream. Local previews and pixel sampling do not trigger it.

Turning the camera off, losing the device or stopping a session clears the image and releases the input. A new recording attempt needs its own confirmation. Copying camera frames adds client work at up to 30 fps. Physical phone battery use, inactive-tab timer throttling and OS suspension remain unmeasured.

### Local observations

The following examples use two Guests per row. Each pair of values is in Guest order. Opening, sustained and gap values refer to decoded audio in milliseconds. Picture counts are yellow and cyan marker frames followed by the number of frames containing both moving bars.

| Recording | Opening | Sustained | Largest gap | Pictures |
| --- | --- | --- | --- | --- |
| Voice desktop | 480 / 480 | 3,600 / 3,640 | 0 / 0 | Audio only |
| Voice mobile | 460 / 460 | 3,280 / 3,420 | 0 / 0 | Audio only |
| Voice after manual retry on desktop | 460 / 460 | 2,620 / 2,560 | 100 / 100 | Audio only |
| Voice after manual retry on mobile | 480 / 460 | 3,000 / 2,800 | 0 / 0 | Audio only |
| Video on desktop | 460 / 460 | 4,220 / 4,040 | 0 / 0 | 13 / 12, then 122 |
| Video before interruption on desktop | 480 / 480 | 6,840 / 6,960 | 0 / 0 | 12 / 13, then 137 |
| Video after recovery on desktop | 460 / 480 | 5,760 / 5,820 | 20 / 20 | 13 / 13, then 108 |
| Video on mobile | 460 / 480 | 3,980 / 4,060 | 0 / 0 | 13 / 14, then 120 |
| Video before interruption on mobile | 460 / 480 | 7,620 / 7,420 | 0 / 0 | 12 / 14, then 142 |
| Video after recovery on mobile | 480 / 480 | 5,380 / 5,320 | 0 / 0 | 12 / 13, then 99 |
| Video over HTTPS on emulated phones | 440 / 420 | 4,380 / 4,380 | 0 / 0 | 13 / 13, then 132 |

The two Voice files after Next contained 48 kHz Opus audio. Withheld startup produced no test tones. In the deliberate mute checks the recorder captured none of the muted microphone's 2,400 Hz signal. Muting playback still left 560 ms on desktop and 580 ms on mobile of the remote 3,000 Hz signal in the file.

The Video files used 30 fps H.264 and 44.1 kHz AAC. In the camera-switch recordings, the recorder saw front, black, front, rear and front again. The 2,400 Hz tone sent while the camera was off lasted 700 ms on desktop and 440 ms on mobile. Four additional mobile startup and recovery runs produced six segments with 12–14 opening frames per camera, 97–138 paired red and blue frames and no interior audio gap longer than 40 ms. Output counts include repeated frames during playout.

## Trusted HTTPS on emulated phones

Run `nub run test:phone` after `nub run test:browser`. The [phone runner](../scripts/test-phone.mjs) creates a one-day loopback certificate and an isolated Chromium trust store. It chooses three temporary TLS ports on 127.0.0.1 and proxies HTTPS and WSS to the app on 3410, the API and Socket.IO on 3411 and LiveKit on 17880. The [phone configuration](../apps/web/playwright.phone.config.ts) sets `WEB_ORIGIN`, `NEXT_PUBLIC_API_URL` and `LIVEKIT_URL` for these endpoints. Chromium uses a temporary HOME and NSS trust database. Node uses `NODE_EXTRA_CA_CERTS` for the child processes only. The [test](../apps/web/test/phone.ts) checks TLS issuer, secure contexts, touch, received WebSocket frames and the absence of insecure HTTP and WebSocket requests in both Guests. It checks two-way motion, audio, chat, the full latest message after rotation, track release on Next and private recording. The local CA and browser profile are removed at exit. System trust is unchanged.

On Linux with Chromium 161.0.8219.4, both contexts observed secure traffic to all four endpoints. The phone recording contained 256 frames. Eight samples showed both moving bars with no unexpected overlays.

The HTTPS check covers emulated Chromium on loopback. [Calls on a physical phone over a trusted HTTPS LAN connection](local-recording.md#connections-and-phones), mobile OS permission prompts, hardware capture, roaming and TURN remain unverified. Marker windows and sampled pixels cannot establish sample-accurate capture, natural speech quality or the absence of every possible overlay. The readiness heartbeat checks advancing video frames, audio player clocks and received audio packets independently for each track. A completed file alone cannot prove uninterrupted playback.

Use synthetic participants only. The phone checks cover calls. Administrative history review and public deployment remain separate work. See the [requirements before real participants](product-overview.md#before-testing-with-real-participants).
