# Ollu.tv development roadmap

The first internal milestone is a working end-to-end text conversation. Validate moderation in that flow before integrating voice and video. The first public release includes all three modes. See the [product overview](product-overview.md) for the scope and product rules.

## 1. Foundation and interface

Set up the monorepo with a web application and backend that run locally. Build the responsive, bilingual entry flow with independent choices for interface language and country room.

This stage is complete when the web application and backend run locally, a person can choose any [available country](adr/0001-matchmaking-by-country-room.md#country-availability) from the menu or globe, and switching between Brazilian Portuguese and English preserves that choice.

## 2. Identity and entry

Build guest entry, optional accounts that can be recovered on another device, and authorized administrative access. The identity issued by the server links a person to their conversations and moderation status. Use FingerprintJS and IP addresses as abuse signals as described in the [guest identity decision](adr/0004-guest-identity-and-abuse-signals.md). Save the first 18+ confirmation per Guest Identity and enforce it in every Mode.

This stage is complete when a guest can start a session without an email address or invitation, an account holder can recover their identity on another device, and dashboard access is restricted to the authorized administrator account.

## 3. Matchmaking and text chat

Start with [matchmaking in Text, Voice and Video](product-overview.md#matchmaking). Bringing all three queues forward lets Guests test reciprocal choices, confirmation, **Next** and **Leave** before calls are available.

Then deliver the first complete text conversation. Keep a history of messages and attachments for each conversation. The chat supports regular and view-once photos and videos and will also be used during calls. The **Next** button ends the current conversation and starts a new search.

This stage is complete when people who select each other's country and the same mode can match, exchange messages and attachments, and look for another conversation. Verify domestic and international matches. A one-sided choice or a different mode must prevent a match. The recipient can open view-once media once.

## 4. Moderation and review

Complete the moderation flow using text conversations. Reporting an active conversation ends it, and the last conversation can be reported for ten minutes after it ends. The dashboard brings together reports, conversation history, and automatic access logs. Global bans escalate as described in the [decision on bans](adr/0003-progressive-bans-with-review.md).

This stage is complete when the administrator can review and act on a report, three valid reports from distinct people within 30 days trigger an automatic ban, and the dashboard supports reversals and early unbans with the correct effect on the escalation count.

## 5. Voice, video, and recording

Add voice and video calls to the existing queues, reusing identity, chat, reporting, and the dashboard. Retain the complete audio of voice calls and the complete audio and video of video calls. Upload recordings to the configured S3 storage, with video compressed in HD. Add call playback to conversation history review.

This stage is complete when participants can talk and report in both modes and the administrator can play the recording and read the messages from the same conversation. The decision to use LiveKit depends on the technical evaluation running in parallel.

## 6. Installation and first public release

Finalize the reproducible setup for a self-hosted instance and verify operation of the official instance. Verify domestic and international journeys in all three modes and both languages, including queues and recording under concurrent use. Validate the applicable recording, retention, deletion, and age assurance requirements before use with real participants. [Product overview](product-overview.md#before-testing-with-real-participants)

This stage is complete when the installation is reproducible and the MVP is publicly available with Text, Voice, and Video.

## Work that can proceed in parallel

- **LiveKit evaluation.** Once the local foundation is running, use the development environment to test voice and video quality, recording from the start of the call, uploads to S3, costs with concurrent calls, and self-hosted operation. Use the results to choose the Stage 5 integration while text chat and moderation are being built.
- **Preparation for real participants.** Start validating recording, retention, deletion, and age assurance requirements for the first release during the foundation stage. Apply the results to the entry and recording stages before testing with real participants.
