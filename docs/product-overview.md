# Ollu.tv product overview

This overview describes the first public release. The [current local flow](#matchmaking) opens a Conversation in all three Modes. The [roadmap](roadmap.md) tracks what remains before release.

## User experience

Starting a conversation with a stranger should take only a few choices. A person selects a country where they want to meet someone and a mode. Both people must choose each other's estimated country and the same mode. They can leave and look for another conversation at any time. The interface should feel familiar to people who use random chat services, with a light, polished visual identity.

- **Text** lets participants exchange messages, photos, and videos. Photos and videos can be regular or view-once.
- **Voice** provides an audio call with the same chat alongside it.
- **Video** provides an audio and video call with the same chat alongside it.

The first public release is for people aged 18 and over. The interface will be available in Brazilian Portuguese and English, independently of the selected room. All modes require age confirmation before entry. Guests can join without an email address or invitation and can chat, skip, and report. An optional account lets participants recover their identity on another device. Administrative access requires an authorized account.

The country menu and globe support all 249 ISO 3166-1 countries and territories. Visitors can choose a country with at least one person online there, including themselves. Clicking or tapping an active country updates the menu and focuses the globe. [Availability and compatibility](adr/0001-matchmaking-by-country-room.md#country-availability) are separate. A country can be available even when nobody there has chosen the visitor's country and mode.

## Matchmaking

The first time a Guest chooses **Start chatting**, they confirm they are 18 or older. The server saves the declaration once per Guest Identity and checks it in every Mode. If the Guest dismisses the prompt or the server cannot save the declaration, they stay on the homepage. **Safety** keeps the history and recording disclosure available independently. Guests with an unknown Origin can browse and request a fresh estimate through **Try again**.

Starting expands the [same globe](matchmaking-globe.md) and enters the [shared queue](adr/0001-matchmaking-by-country-room.md#queue-order) with the accepted Country Room and Mode. The online count includes the viewer and compatible Guests, including those outside the queue. Routes preview city activity until the server reserves a pair. The service never widens the choices automatically.

During **Searching** and **Waiting for someone new**, the controlling tab can change the Search in two ways.

- **On the globe**, click or tap another highlighted country at any time. The globe stays expanded and follows the new target. The Guest keeps their Origin and Mode.
- **After 20 seconds**, the **Change country or mode** button opens a dialog. The Guest can change either choice and select **Start new search**, or choose **Keep waiting** to preserve their place.

Both ways of starting a new Search reset the timer and queue position. Exploring the globe or selecting the current country preserves both. Once **Connecting** begins, the target stays fixed for that Reservation and any resulting Match.

After both tabs respond, **Match found** opens the Conversation screen in the selected Mode. Each Guest sees the other person's estimated country and, when available, city. **Next** starts a new Search with the same choices. **Leave** returns home. In either case the other Guest automatically searches again in their current Country Room and Mode. Search and Reservation require no camera or microphone access and create no Conversation History.

A real confirmed Match starts one private Conversation linked to both Guest Identities. Taking control in another tab or recovering the Match within 15 seconds preserves the Conversation. Only the current controlling tab can participate. Leaving through the logo requires confirmation. Leaving, choosing **Next**, losing access or failing to recover in time ends the Conversation. Development previews and simulated visitors create no Conversation History and request no devices.

### Chat

Text keeps the chat open. Voice and Video start with chat closed on phones and open on wider screens. Guests can send up to 2,000 characters, including emojis and line breaks, even while a call is starting. Each message receives its place in Conversation History and a server timestamp before the sender sees a check. A retry uses the original message identifier and stays in that Conversation.

Guests can preview and send one photo or video with each message. Photos can be up to 10 MB. Videos can be up to 100 MB and two minutes long. Either participant can reopen a regular attachment during the same active Conversation. Changing partners ends access to previous attachments.

One check means the server saved the message. Two checks mean the recipient's controlling tab received it. The checks become highlighted when the message is visible in the open chat with that tab in the foreground. Reading a message leaves its attachment unopened. With the chat closed, only the unread count appears on the chat button. New messages do not play a sound or open the panel.

### Recording recovery

Voice and Video withhold transmission and pause the call timer until the recorder is ready. Both Guests see when recording is preparing, active or paused. If recording fails, they can still chat while the Match stays connected. Ollu.tv retries for 30 seconds, then either Guest can choose **Try call again** in the same Conversation. The call resumes with the accumulated time and device choices. Conversation History keeps each recorded portion and identifies incomplete or failed recordings. The 15-second Match recovery window runs independently.

## Moderation

Each report appears in the dashboard with the conversation history, including messages. Reporting an active conversation ends the match. Participants can report their last conversation for up to ten minutes after it ends. The administrator can open any conversation in an account or guest's history and review its messages and any recording. The system automatically logs who accessed each conversation and when. The official instance starts with one administrator, who intends to consult conversation history only in serious cases.

Each new photo or video defaults to regular sharing. The sender can select **View once** in the preview, which explains that an authorized Administrator may review the file later. The sender cannot reopen it after sending. The recipient can display it once across tabs and devices. A failure before the first image or video frame loads allows a retry. Once displayed, closing the viewer ends access.

The file stays labeled as view-once in Conversation History. Future administrative review requires authorization and a separate audit record for each access. The product preference is to explain this rule in the terms of use.

Three valid reports from distinct people against the same participant within 30 days trigger an automatic ban. It counts toward escalation as soon as it is issued. An administrator can act on the first report. Bans apply across all rooms and modes and last 24 hours for the first ban, seven days for the second, and indefinitely for the third. Each new automatic ban requires three new reports. The administrator can reverse a ban issued in error or lift it early. A reversal removes the ban from the escalation count, and an early unban keeps it in the count. The indefinite ban screen directs the participant to request a review by email. The contact on the official instance is `devtheryston@gmail.com`.

## Guest identity

The backend issues a guest identifier to track the session, conversation history, and moderation status. The free version of FingerprintJS helps flag attempts to return with a new identity. IP addresses help limit high-volume abuse through temporary rate limits. Fingerprints can match across browsers and IP addresses can be shared. If it is unclear whether reports came from distinct people, the case goes to review before an automatic ban takes effect. History and bans are tied to the identity issued by the service. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [FingerprintJS license](https://github.com/fingerprintjs/fingerprintjs/blob/master/docs/licensing.md) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)

## Distribution and data

The [monorepo](../README.md#local-development) contains the Next.js web app, NestJS API and shared contracts. The open-source release must support self-hosting with independent moderation and data. All conversations have a history. Voice calls retain the complete audio, and video calls retain the complete audio and video. Recordings are stored in S3, configured through environment variables. Video recordings are compressed in HD. The product preference is to retain history without automatic expiration and disclose recording in the terms of use. The policy for real user data still requires validation.

The [local recording check](local-recording.md) uses self-hosted LiveKit and Egress with synthetic audio and video. It verifies the opening signals, private S3-compatible uploads and resource use during two simultaneous calls. Speech quality and sustained capacity still need validation. The web application and backend remain responsible for identity, queues, chat, reports, and bans. [LiveKit Egress](https://docs.livekit.io/transport/self-hosting/egress/) · [Recording destinations](https://docs.livekit.io/transport/media/ingress-egress/egress/outputs/)

## Before testing with real participants

Review how the service estimates origin from IP addresses, including any transfers to location providers. Guests can see city and country totals from the first person in a group. Even a single visitor's estimated city may be visible. Review the notice, the precision of public markers and the lifetime of temporary location data before enabling this feature for real participants.

Validate the rules for audio and video recording where participants are physically located. The country room is a matchmaking preference. Also validate the lawful basis for processing, the need for retention, deletion, and the storage location. Brazil's LGPD calls for deletion once processing ends, subject to exceptions for retention. California and Florida have their own rules for consent to record communications. [LGPD, Articles 6, 15, 16, and 33](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [California, Section 632](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=PEN&sectionNum=632.) · [Florida, Section 934.03](https://www.flsenate.gov/Laws/Statutes/2025/934.03)

Validate that the entry flow meets applicable age assurance requirements. In Brazil, Article 9 of the Digital Child and Adolescent Statute prohibits relying on self-declaration alone in the situations it covers. [Digital Child and Adolescent Statute, Article 9](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm) · [ANPD age assurance guidance](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes)

## Work areas

All work areas are part of the first public release. The [roadmap](roadmap.md) sets out the build order, expected outcomes, and work that can proceed in parallel.

| Work area | Expected outcome |
| --- | --- |
| Foundation and interface | A locally runnable monorepo, responsive web application, backend, Brazilian Portuguese and English interface, and independent language and country selection. |
| Identity and entry | Guest sessions, optional recoverable accounts, age confirmation in all three modes, and authorized administrative access. |
| Matchmaking and chat | Queues that respect reciprocal country choices and mode, one-to-one conversations, a Next button, shared chat, and regular or view-once photos and videos. |
| Voice, video, and recording | Calls with chat, complete audio and video as applicable to the mode, compressed HD video recordings, and upload to S3. |
| Moderation and review | Reporting during the conversation and for ten minutes after it ends, history review, access logs, and progressive global bans with reversal and early unbanning. |
| Installation and launch | Reproducible self-hosting, queues and recording under concurrent use, privacy and age assurance validation, and preparation for the first public release. |

The local build uses PostgreSQL for Guest Identity and age confirmation, and Redis for live presence and matchmaking. Account sign-in and hosting for the official instance remain open design decisions.

## Decision records

- [Matchmaking by country room](adr/0001-matchmaking-by-country-room.md)
- [Complete conversation history for moderation](adr/0002-conversation-history-for-moderation.md)
- [Progressive bans with review](adr/0003-progressive-bans-with-review.md)
- [Guest identity and abuse signals](adr/0004-guest-identity-and-abuse-signals.md)
- [Ollu.tv glossary](../GLOSSARY.md)
