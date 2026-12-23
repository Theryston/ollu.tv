# Ollu.tv development roadmap

Checked items are complete in the local build. Guests can [find a partner](product-overview.md#matchmaking) in Text, Voice and Video. The current flow opens a private Conversation for each real Match.

**Next milestone.** Deliver [chat and recorded calls locally](https://github.com/Theryston/ollu.tv/issues/30). Start with shared chat in all three Modes and validate self-hosted recording with synthetic media in parallel. Keep Report disabled until moderation is ready.

## 1. Foundation and interface

- [x] Run the [web app and API](../README.md#local-development) locally with PostgreSQL and Redis.
- [x] Preserve the Country Room and Mode when switching between Brazilian Portuguese and English.
- [x] Show live presence on the interactive globe with a 2D fallback.
- [x] Let Guests select any [available country](adr/0001-matchmaking-by-country-room.md#country-availability) from the menu or map.
- [x] Verify the [globe and search controls](matchmaking-globe.md) on desktop and with emulated touch input.
- [ ] Measure the 30 fps target on a [physical phone](globe-performance.md#reproduce-on-a-phone).

## 2. Identity and entry

- [x] Issue a Guest Identity on the server without requiring an email address or invitation.
- [x] Save the first successful 18+ confirmation and check it across tabs, visits and Modes.
- [ ] Support optional Accounts that can be recovered on another device.
- [ ] Restrict dashboard access to authorized Administrators.
- [ ] Implement the [abuse signals](adr/0004-guest-identity-and-abuse-signals.md) using FingerprintJS and IP addresses.
- [x] Link Conversations to both Guest Identities.
- [ ] Link moderation decisions to the identity issued by the service.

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
- [x] Show saved, delivered and read receipts and a silent unread count when chat is closed.
- [x] Save messages and attachments in [Conversation History](adr/0002-conversation-history-for-moderation.md).
- [x] Support regular photos and videos.
- [x] Support view-once photos and videos that the recipient can open only once.
- [x] End the Conversation on **Next**, **Leave**, recovery expiry or loss of access.

## 4. Voice, video, and recording

- [x] Choose self-hosted LiveKit and Egress for [local recording tests](local-recording.md).
- [ ] Connect Voice Matches to audio calls and record both participants' complete audio.
- [ ] Connect Video Matches to video calls and record both participants' complete audio and video.
- [ ] Reuse identity, text chat and reporting during calls in both Modes.
- [ ] Compress video in HD and upload recordings to the configured S3 storage.
- [ ] Let Administrators play recordings alongside messages from the same Conversation.

## 5. Moderation and review

- [x] Enforce an [active Ban](../apps/api/test/match-access.test.ts) across Country Rooms and Modes, including ongoing matchmaking.
- [ ] End an active Conversation when a participant reports it and link its history to the Report.
- [ ] Allow participants to report their last Conversation for ten minutes after it ends.
- [ ] Let Administrators review and act on the first Report in the dashboard.
- [ ] Show Conversation History, including labeled view-once media, and log each administrative review.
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
