# Ollu.tv development roadmap

Checked items are complete in the local build. Guests can [find a partner](product-overview.md#matchmaking), chat in all three Modes and join recorded Voice and Video calls. The [Conversation checks](conversation-acceptance.md) document synthetic media results, device coverage and outstanding limits.

Guests can [report current and recent Conversations](product-overview.md#reporting-a-conversation) in all three Modes. Administrators can [review Conversation History and manage Bans](../README.md#administrator-access). Stage 5 still requires automatic escalation.

## 1. Foundation and interface

- [x] Run the [web app and API](../README.md#local-development) locally with PostgreSQL and Redis.
- [x] Preserve the Country Room and Mode when switching between Brazilian Portuguese and English.
- [x] Show live presence on the interactive globe with a 2D fallback.
- [x] Let Guests select any [available country](adr/0001-matchmaking-by-country-room.md#country-availability) from the menu or map.
- [x] Verify the [globe and search controls](matchmaking-globe.md) on desktop and with emulated touch input.

## 2. Identity and entry

In the first public release, everyone joins Conversations as a [Guest](adr/0004-guest-identity-and-abuse-signals.md). Public registration and recovery of a Guest Identity on another device are out of scope.

- [x] Issue a Guest Identity on the server without requiring an email address or invitation.
- [x] Save the first successful 18+ confirmation and check it across tabs, visits and Modes.
- [x] Link Conversations to both Guest Identities.

### Administrator access and abuse signals

- [x] Manage individual Administrator Accounts with a local server command. Support email and password sign-in, sign-out, [session expiry and revocation](adr/0004-guest-identity-and-abuse-signals.md#administrator-access).
- [x] Restrict the `/admin` dashboard and its API to signed-in Accounts with Administrator privileges.
- [x] Apply separate [temporary IP limits](adr/0004-guest-identity-and-abuse-signals.md#temporary-ip-limits) to Guest Identity creation, Search starts and failed sign-ins.
- [x] Restore the same Guest after cookie loss with a [browser key and matching fingerprint](adr/0004-guest-identity-and-abuse-signals.md#fingerprint-signals).
- [x] Collect the FingerprintJS signal at Search start, tolerate missing signals and expire derived identifiers after 30 days.

### Reporting and the administrative queue

- [x] Let Guests [report a Conversation](product-overview.md#reporting-a-conversation) in any Mode during the Match or within ten minutes of its end. Include the homepage and Search.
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
- [ ] Exercise calls over [trusted HTTPS on a physical phone](local-recording.md#connections-and-phones) using synthetic media.

## 5. Moderation and review

- [x] Enforce an [active Ban](../apps/api/test/match-access.test.ts) across Country Rooms and Modes, including ongoing matchmaking.
- [x] Link manual decisions to the Guest Identity and record the Administrator, timestamp, reason and expiry.
- [x] Support a chosen expiry or an indefinite Ban, a Ban Reversal and an Early Unban. Show the expiry or indefinite duration when a banned Guest chooses **Start chatting**.
- [x] Accept [Appeals](../apps/api/test/appeals.test.ts) and link each pending request to the visitor profile.
- [x] Filter visitors by Conversation activity, location, Reports and age confirmation.
- [x] Let Administrators review and act on the first Report in the dashboard.
- [x] Show Conversation History, including labeled view-once media, and log each administrative review.
- [x] Let Administrators play recordings alongside messages from the same Conversation.
- [ ] Apply [progressive global Bans](adr/0003-progressive-bans-with-review.md) after three new valid Reports from distinct people within 30 days.
- [ ] Remove a reversed Ban from the escalation count and keep an early unban in the count.

## 6. Installation and first public release

- [ ] Verify a reproducible installation for self-hosted instances.
- [ ] Verify operation of the official instance.
- [ ] Verify domestic and international journeys in all three Modes and both languages.
- [ ] Validate queues and recording together under concurrent use.
- [ ] Apply the [requirements for real participants](product-overview.md#before-testing-with-real-participants) before testing with them.
- [ ] Release Text, Voice and Video publicly.

## Work that can proceed in parallel

- [x] **LiveKit evaluation.** Verify [synthetic Voice and Video](local-recording.md#verification-notes), opening markers, private S3-compatible uploads and concurrent local resource use.
- [ ] **Preparation for real participants.** Validate location estimates, recording, retention, deletion and age assurance requirements.
