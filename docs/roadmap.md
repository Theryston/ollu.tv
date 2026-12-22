# Ollu.tv development roadmap

**Current local build.** Guests can [find a partner](product-overview.md#matchmaking) in Text, Voice and Video. The flow reaches **Match found**, with **Next** and **Leave**. Messaging, calls and recording are still planned.

**Next milestone.** Let a confirmed pair exchange messages in Text. Validate moderation in that flow before integrating calls. The [first public release](product-overview.md) includes all three Modes.

## 1. Foundation and interface

**Complete locally.** The [web app and API](../README.md#local-development) run together with PostgreSQL and Redis. The responsive homepage shows live presence on an interactive globe with a 2D fallback. Guests can select any [available country](adr/0001-matchmaking-by-country-room.md#country-availability) from the menu or map. Switching between Brazilian Portuguese and English preserves the Country Room and Mode.

The [browser checks](matchmaking-globe.md) cover desktop and emulated touch input. [Frame-rate validation on a physical phone](globe-performance.md#reproduce-on-a-phone) remains open.

## 2. Identity and entry

**Available locally.** The server issues a Guest Identity without an email address or invitation. It saves the first successful 18+ confirmation and checks it across tabs, visits and Modes.

**Remaining work.** Support optional Accounts that can be recovered on another device, restrict dashboard access to authorized Administrators and implement the [abuse signals](adr/0004-guest-identity-and-abuse-signals.md). Link conversations and moderation decisions to the identity issued by the service.

## 3. Matchmaking and text chat

**Available locally.** The [shared queue](adr/0001-matchmaking-by-country-room.md#queue-order) matches reciprocal country choices in the same Mode. During a Search the controlling tab can choose another highlighted country directly on the expanded globe. That starts a fresh Search in the same Mode. Both tabs must acknowledge a Reservation before the pair is confirmed.

**Remaining work.** Open a text Conversation for a confirmed Text pair. Save messages and attachments in [Conversation History](adr/0002-conversation-history-for-moderation.md). Support regular and view-once photos and videos. Reuse the chat during calls in Stage 5. **Next** ends the Conversation and starts a new Search for the Guest who chose it.

This stage is complete when people who select each other's country and the same mode can match, exchange messages and attachments, and look for another conversation. Verify domestic and international matches. A one-sided choice or a different mode must prevent a match. The recipient can open view-once media once.

## 4. Moderation and review

Complete the moderation flow using text conversations. Reporting an active conversation ends it, and the last conversation can be reported for ten minutes after it ends. The dashboard brings together reports, conversation history, and automatic access logs. Global bans escalate as described in the [decision on bans](adr/0003-progressive-bans-with-review.md).

This stage is complete when the administrator can review and act on a report, three valid reports from distinct people within 30 days trigger an automatic ban, and the dashboard supports reversals and early unbans with the correct effect on the escalation count.

## 5. Voice, video, and recording

Add voice and video calls to the existing queues, reusing identity, chat, reporting, and the dashboard. Retain the complete audio of voice calls and the complete audio and video of video calls. Upload recordings to the configured S3 storage, with video compressed in HD. Add call playback to conversation history review.

This stage is complete when participants can talk and report in both modes and the administrator can play the recording and read the messages from the same conversation. The decision to use LiveKit depends on the [technical evaluation](#work-that-can-proceed-in-parallel).

## 6. Installation and first public release

Finalize the reproducible setup for a self-hosted instance and verify operation of the official instance. Verify domestic and international journeys in all three modes and both languages, including queues and recording under concurrent use. Validate the applicable recording, retention, deletion, and age assurance requirements before use with real participants. [Product overview](product-overview.md#before-testing-with-real-participants)

This stage is complete when the installation is reproducible and the MVP is publicly available with Text, Voice, and Video.

## Work that can proceed in parallel

- **LiveKit evaluation.** Use the development environment to test voice and video quality, recording from the start of the call, uploads to S3, costs with concurrent calls, and self-hosted operation. Use the results to choose the Stage 5 integration while text chat and moderation are being built.
- **Preparation for real participants.** Validate [location estimates, recording, retention, deletion and age assurance](product-overview.md#before-testing-with-real-participants). Apply the results before testing with real participants.
