# Ollu.tv development roadmap

Checked items are complete in the local build. Guests can [find a partner](product-overview.md#matchmaking), chat in all three Modes and join recorded Voice and Video calls. The [Conversation checks](conversation-acceptance.md) document synthetic media results, device coverage and outstanding limits.

Guests can [report current and recent Conversations](product-overview.md#reporting-a-conversation) in all three Modes and [appeal an active Ban](product-overview.md#appealing-a-ban) from the homepage. Administrators can [find visitors, review Reports and Appeals, and manage Bans](../README.md#administrator-access). [Automatic escalation](#automatic-escalation) applies after three eligible reports from distinct people.

## 1. Foundation and interface

- [x] Run the [web app and API](../README.md#local-development) locally with PostgreSQL and Redis.
- [x] Preserve the Country Room and Mode when switching between Brazilian Portuguese and English.
- [x] Show live presence on the interactive globe with a 2D fallback.
- [x] Let Guests select any [available country](adr/0001-matchmaking-by-country-room.md#country-availability) from the menu or map.
- [x] Verify the [globe and search controls](matchmaking-globe.md) on desktop and with emulated touch input.
- [x] Use [accessible skeletons](../apps/web/DESIGN.md#loading-states) for pending content and actions across the dashboard, entry, reporting and chat. Preserve the matchmaking animation.

## 2. Identity and entry

In the first public release, everyone joins Conversations as a [Guest](adr/0004-guest-identity-and-abuse-signals.md). Public registration and recovery of a Guest Identity on another device are out of scope.

- [x] Issue a Guest Identity on the server without requiring an email address or invitation.
- [x] Preserve the Guest Identity when the fingerprint changes under a valid cookie. After cookie loss, require a browser key and matching fingerprint for [same-browser recovery](adr/0004-guest-identity-and-abuse-signals.md#same-browser-recovery) within 30 days.
- [x] Verify that [recovery across API instances](../apps/api/test/guest-recognition.test.ts) preserves age confirmation, Bans and Appeal access. Keep profiles separate when only fingerprints match.
- [x] Save the first successful 18+ confirmation and check it across tabs, visits and Modes.
- [x] Link Conversations to both Guest Identities.
- [x] Explain an [unknown Origin](../apps/web/test/match-origin.acceptance.ts), offer a fresh estimate and expose the test location shortcut in the local simulator.

### Administrator access and abuse signals

- [x] Manage individual Administrator Accounts with a local server command. Support email and password sign-in, a five-minute access JWT, rotating refresh tokens, sign-out and [session expiry and revocation](adr/0004-guest-identity-and-abuse-signals.md#administrator-access).
- [x] Restrict the `/admin` dashboard and its API to signed-in Accounts with Administrator privileges.
- [x] Apply separate [temporary IP limits](adr/0004-guest-identity-and-abuse-signals.md#temporary-ip-limits) to Guest Identity creation, Search starts and failed sign-ins.
- [x] Use FingerprintJS for session recognition and [Search signals](../apps/api/test/signals.test.ts). Allow entry when collection fails, record unavailable Search signals and expire derived identifiers after 30 days.

### Reporting and the administrative queue

- [x] Let Guests [report a Conversation](product-overview.md#reporting-a-conversation) in any Mode during the Match or within ten minutes of its end. Include the homepage and Search.
- [x] Show one row per Conversation. Require a reason and explicit submission. Keep the comment optional and preserve the form if the Conversation ends.
- [x] Cancel Search when the picker opens and offer to rejoin at the back. Keep an ongoing call and its controls available while composing a Report.
- [x] Save one Report per participant per Conversation with both Guest Identities and a link to Conversation History. Verify retries and expiry.
- [x] End only the reported Match after saving. Prevent [new Matches between the pair](adr/0001-matchmaking-by-country-room.md#queue-order) for 24 hours across all Modes and Country Rooms.
- [x] Show Administrators the Report queue with [possible repeat abuse and overlapping reporter signals](adr/0004-guest-identity-and-abuse-signals.md#fingerprint-signals).

## 3. Matchmaking and text chat

### Matchmaking

- [x] Match domestic and international Guests with reciprocal country choices in the same Mode. Reject one-sided choices and different Modes.
- [x] Apply the [queue rules](adr/0001-matchmaking-by-country-room.md#queue-order) for wait time, draws and recent partners.
- [x] Expand the globe on Start and guide the pulse to the viewer's marker.
- [x] Let the controlling tab [switch countries on the globe](matchmaking-globe.md#changing-the-target) immediately. Keep the Origin and Mode, then reset the timer and queue position.
- [x] Offer **Change country or mode** after 20 seconds and preserve the queue position on **Keep waiting**.
- [x] Require both controlling tabs to acknowledge a Reservation before confirming a Match.
- [x] Support control transfer between tabs and [recovery after disconnection](adr/0001-matchmaking-by-country-room.md#reservation-and-recovery).
- [x] Let **Next** restart the Search and **Leave** return the Guest home. Automatically restart the other Guest’s Search in both cases.
- [x] Test [presence](presence-capacity.md) and [matchmaking](matchmaking-capacity.md) with 5,000 connections across two API instances.

### Text chat

- [x] Open a private Conversation after a real Match and keep its ID across reconnects and tab transfers.
- [x] Exchange messages in real time in all three Modes.
- [x] Preserve the editable draft during Match recovery and restore missed messages in order.
- [x] Show saved, delivered and read receipts and a silent unread count when chat is closed.
- [x] Save messages and attachments in [Conversation History](adr/0002-conversation-history-for-moderation.md).
- [x] Show regular photos and play videos directly in [chat](product-overview.md#chat).
- [x] Give recipients one opening for View-once Media, with a blurred preview and confirmation before closing.
- [x] Support fullscreen playback in chat and in the View-once dialog. Keep the same video open when leaving fullscreen.
- [x] End the Conversation on **Next**, **Leave**, recovery expiry or loss of access.

## 4. Voice, video, and recording

- [x] Connect matched Guests through self-hosted LiveKit and Egress with chat available during setup.
- [x] Support receive-only participation, camera switching and a movable self view.
- [x] Let Guests mute input and playback independently and switch microphones and speakers where the browser supports it.
- [x] Wait for recorder readiness before transmitting device audio or video.
- [x] Record both Guests' transmitted audio in Voice and a side-by-side 720p picture with audio in Video. Store files in private S3-compatible storage.
- [x] Pause media and call time during [recording interruptions](product-overview.md#calls-and-recovery). Retry automatically for 30 seconds, then offer manual retry.
- [x] Resume calls after Match recovery or tab transfer with the same history, elapsed time and media choices.
- [x] Verify two-way Voice and Video with synthetic media on [Android over USB](conversation-acceptance.md#android-over-usb).

## 5. Moderation and review

### Visitor directory and review

- [x] Give [Visitors, Reports and Appeals](product-overview.md#administrator-access-and-queue) separate pages under a shared header. Link each case to the relevant visitor profiles.
- [x] Search by Guest ID and Ban status. Combine [advanced filters](product-overview.md#visitor-filters) for activity, location, Reports and age confirmation. Preserve applied filters in the URL.
- [x] Let Administrators act on the first Report or open a visitor profile directly.
- [x] Show Conversation History, including labeled View-once Media, and log each administrative review.
- [x] Let Administrators play recordings alongside messages from the same Conversation.

### Bans and Appeals

- [x] Enforce an [active Ban](../apps/api/test/match-access.test.ts) across Country Rooms and Modes, including ongoing matchmaking.
- [x] Link manual decisions to the Guest Identity and record the Administrator, timestamp, reason and expiry.
- [x] Support a chosen expiry or an indefinite Ban, a Ban Reversal and an Early Unban. Show the decision history on the visitor’s Ban page.
- [x] Check access before expanding the globe on **Start chatting**. Show the local expiry or indefinite duration in the [homepage dialog](../apps/web/test/guest-ban.acceptance.ts).
- [x] Accept [one Appeal per active Ban](../apps/api/test/appeals.test.ts) in the dialog. List requests oldest first and remove them from the queue when the Ban ends.

### Automatic escalation

- [x] Apply [progressive global Bans](adr/0003-progressive-bans-with-review.md#automatic-escalation) after three new eligible Reports from distinct people within 30 days. Progress from 24 hours to seven days to indefinite.
- [x] Hold missing or overlapping reporter signals for [Administrator review](../README.md#review-reporter-independence). Link each automatic decision to three Reports.
- [x] Serialize [concurrent Reports and reviews](../apps/api/test/escalation.test.ts) across workers. Close the round after each automatic Ban.
- [x] Count only automatic Bans. Exclude reversals and retain expired or early-lifted Bans.

## 6. Installation and first public release

- [ ] Verify a reproducible installation for self-hosted instances.
- [ ] Verify operation of the official instance.
- [ ] Verify domestic and international journeys in all three Modes and both languages.
- [ ] Validate queues and recording together under concurrent use.
- [ ] Apply the [requirements for real participants](product-overview.md#before-testing-with-real-participants) before testing with them.
- [ ] Release Text, Voice and Video publicly.

## Work that can proceed in parallel

- [x] **LiveKit evaluation.** Verify [synthetic Voice and Video](local-recording.md#verification-notes), opening markers, private S3-compatible uploads and concurrent local resource use.
- [ ] **Preparation for real participants.** Validate location estimates, browser recognition, recording, moderation data including Appeals, retention, deletion and age assurance requirements.
