# Ollu.tv product overview

This overview describes the first public release. The [local build](../README.md#local-development) supports chat and recorded calls with synthetic Guests and media. **Report** remains disabled in all three Modes. The [roadmap](roadmap.md) tracks what remains before release.

## User experience

Starting a conversation with a stranger should take only a few choices. A person selects a country where they want to meet someone and a mode. Both people must choose each other's estimated country and the same mode. They can leave and look for another conversation at any time. The interface should feel familiar to people who use random chat services, with a light, polished visual identity.

- **Text** lets participants exchange messages, photos, and videos. Photos and videos can be regular or view-once.
- **Voice** provides an audio call with the same chat alongside it.
- **Video** provides an audio and video call with the same chat alongside it.

The first public release is for people aged 18 and over. All participants join as Guests without registration, an email address or an invitation. They can choose Brazilian Portuguese or English independently of the Country Room. All Modes require age confirmation before entry.

The country menu and globe support all 249 ISO 3166-1 countries and territories. Visitors can choose a country with at least one person online there, including themselves. Clicking or tapping an active country updates the menu and focuses the globe. [Availability and compatibility](adr/0001-matchmaking-by-country-room.md#country-availability) are separate. A country can be available even when nobody there has chosen the visitor's country and mode.

## Matchmaking

The first time a Guest chooses **Start chatting**, they confirm they are 18 or older. The server saves the declaration once per Guest Identity and checks it in every Mode. If the Guest dismisses the prompt or the server cannot save the declaration, they stay on the homepage. **Safety** keeps the history and recording disclosure available independently. Guests with an unknown Origin can browse and request a fresh estimate through **Try again**.

Starting expands the [same globe](matchmaking-globe.md) and enters the [shared queue](adr/0001-matchmaking-by-country-room.md#queue-order) with the accepted Country Room and Mode. The online count includes the viewer and compatible Guests, including those outside the queue. Routes preview city activity until the server reserves a pair. The service never widens the choices automatically.

During **Searching** and **Waiting for someone new**, the controlling tab can change the Search in two ways.

- **On the globe**, click or tap another highlighted country at any time. The globe stays expanded and follows the new target. The Guest keeps their Origin and Mode.
- **After 20 seconds**, the **Change country or mode** button opens a dialog. The Guest can change either choice and select **Start new search**, or choose **Keep waiting** to preserve their place.

Both ways of starting a new Search reset the timer and queue position. Exploring the globe or selecting the current country preserves both. Once **Connecting** begins, the target stays fixed for that Reservation and any resulting Match.

After both controlling tabs respond, **Match found** opens one private Conversation linked to both Guest Identities in the selected Mode. Each Guest sees the other person's estimated country and, when available, city. Search, Reservation, development previews and simulated visitors request no devices and create no Conversation History.

**Next** starts a fresh Search with the same choices. **Leave** returns home directly. The logo asks for confirmation first. When a Guest leaves, loses access or fails to recover the Match in time, the Conversation ends and capture and playback stop. Drafts, uploads and retries stay isolated from later Matches. The remaining eligible Guest automatically searches again in the same Country Room and Mode. They can cancel the Search or retry if it fails.

### Chat

Text keeps the chat open. Voice and Video start with chat closed on phones and open on wider screens. Guests can send up to 2,000 characters, including emojis and line breaks, even while a call is starting. Each message receives its place in Conversation History and a server timestamp before the sender sees a check. A retry uses the original message identifier and stays in that Conversation.

One check means the server saved the message. Two checks mean the recipient's controlling tab received it. The checks become highlighted when the message is visible in the open chat with that tab in the foreground. Reading a message never spends a View-once opening. With the chat closed, only the unread count appears on the chat button. New messages do not play a sound or open the panel.

Guests can preview and send one photo or video with each message. Photos can be up to 10 MB. Videos can be up to 100 MB and two minutes long. The app can [convert additional formats](../README.md#exchange-messages-after-a-match) for playback. Each selection defaults to regular sharing. Both participants see regular photos and can play regular videos directly in the message during the active Conversation. The inline player and View-once viewer share the same video controls. Entering or leaving fullscreen preserves playback and uses the same opening. It leaves the View-once dialog open without requesting confirmation.

The sender can select **View once** in the preview and cannot reopen the file after sending. The recipient sees a heavily blurred preview and gets one opening across tabs and devices. If the image or first video frame fails to load, the recipient can retry. After display, the viewer asks for confirmation before closing. Confirming leaves an opened label in chat. The file stays labeled as view-once in Conversation History for authorized review.

### Calls and recovery

Text never requests devices. After a Voice or Video Match, the controlling tab joins automatically with sound and microphone enabled by default. Video prefers the front camera. If permission is pending or denied, or hardware is missing, Guests can still receive media, use any permitted input and retry an unavailable device. Both Guests see device status.

The microphone controls outgoing audio. Muting sound silences local playback and leaves the recording unchanged. Guests can choose the system default or a specific microphone and speaker from the devices their browser exposes. When speaker selection is unavailable, Guests can route playback through system settings. Changing devices preserves mute. Explicit device and sound choices carry over between Matches until the Guest returns home.

The Voice animation responds to the partner's audio. Video Guests can turn the camera off independently, switch between available front and rear cameras and move the self view to another corner by dragging, tapping or using arrow keys.

The browser can show a local preview during setup. Transmission of device audio and video waits for both Guests to connect and for the recorder to confirm the tracks. The timer counts connected call time. The Conversation screen omits recording indicators. The entry prompt and **Safety** retain the recording disclosure. A recorder failure pauses transmission and the timer while both Guests can keep chatting. After 30 seconds of automatic retries, either Guest can choose **Try call again** with the same partner.

During **Reconnecting**, the Match has its own 15-second recovery window. Media, sending and attachment access pause. The history stays visible and the draft remains editable. Recovery restores missed messages without sending the draft or extending the recorder deadline. Reclaiming a Search has a separate 30-second window.

Taking control in another tab preserves the same Conversation, history and accumulated call time. The former tab loses access and stops capture and playback. A resumed call requires fresh recording approval. Conversation History keeps the recorded portions under the original Conversation and distinguishes complete, incomplete and failed attempts.

## Moderation

The local build enforces active Bans. Reporting and administrative review are planned for release. Each Report will appear in the dashboard with its Conversation History. Reporting an active Conversation will end the Match. The last Conversation will remain reportable for ten minutes after it ends.

Only Administrators will have Accounts. They will sign in with an email address and password. The server must verify that the signed-in Account has Administrator privileges before granting access to `/admin` or its API.

An authorized Administrator must be able to review messages, recordings and labeled View-once Media in any Guest's Conversation History. Each review must log the Administrator, Conversation and timestamp. The product preference is to disclose this access in the terms of use. The official instance starts with one administrator, who intends to consult conversation history only in serious cases.

Three valid reports from distinct people against the same participant within 30 days trigger an automatic ban. It counts toward escalation as soon as it is issued. An administrator can act on the first report. Bans apply across all rooms and modes and last 24 hours for the first ban, seven days for the second, and indefinitely for the third. Each new automatic ban requires three new reports. The administrator can reverse a ban issued in error or lift it early. A reversal removes the ban from the escalation count, and an early unban keeps it in the count. The indefinite ban screen directs the participant to request a review by email. The contact on the official instance is `devtheryston@gmail.com`.

## Guest identity

The backend issues a guest identifier to track the session, conversation history, and moderation status. The free version of FingerprintJS helps flag attempts to return with a new identity. IP addresses help limit high-volume abuse through temporary rate limits. Fingerprints can match across browsers and IP addresses can be shared. If it is unclear whether reports came from distinct people, the case goes to review before an automatic ban takes effect. History and bans are tied to the identity issued by the service. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [FingerprintJS license](https://github.com/fingerprintjs/fingerprintjs/blob/master/docs/licensing.md) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)

## Distribution and data

The [monorepo](../README.md#local-development) contains the Next.js web app, NestJS API and shared contracts. The open-source release must support self-hosting with independent moderation and data. The [history decision](adr/0002-conversation-history-for-moderation.md) requires complete recordings of both participants' transmitted audio in Voice and both audio and video in Video. The product preference is to retain history without automatic expiration and disclose recording in the terms of use. The policy for real user data still requires validation.

Locally, PostgreSQL stores Conversation History and private references to files in S3-compatible storage. Self-hosted LiveKit and Egress record Voice as audio and Video as a compressed 720p picture with both participants side by side and chat outside the frame. The [Conversation checks](conversation-acceptance.md) exercise real matchmaking with synthetic media. A separate [recording check](local-recording.md) measures two simultaneous calls outside matchmaking. Speech quality and sustained capacity still need validation. [LiveKit Egress](https://docs.livekit.io/transport/self-hosting/egress/) · [Recording destinations](https://docs.livekit.io/transport/media/ingress-egress/egress/outputs/)

## Before testing with real participants

Review how the service estimates origin from IP addresses, including any transfers to location providers. Guests can see city and country totals from the first person in a group. Even a single visitor's estimated city may be visible. Review the notice, the precision of public markers and the lifetime of temporary location data before enabling this feature for real participants.

Validate the rules for audio and video recording where participants are physically located. The country room is a matchmaking preference. Also validate the lawful basis for processing, the need for retention, deletion, and the storage location. Brazil's LGPD calls for deletion once processing ends, subject to exceptions for retention. California and Florida have their own rules for consent to record communications. [LGPD, Articles 6, 15, 16, and 33](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [California, Section 632](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=PEN&sectionNum=632.) · [Florida, Section 934.03](https://www.flsenate.gov/Laws/Statutes/2025/934.03)

Validate that the entry flow meets applicable age assurance requirements. In Brazil, Article 9 of the Digital Child and Adolescent Statute prohibits relying on self-declaration alone in the situations it covers. [Digital Child and Adolescent Statute, Article 9](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm) · [ANPD age assurance guidance](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes)

## Work areas

All work areas are part of the first public release. The [roadmap](roadmap.md) sets out the build order, expected outcomes, and work that can proceed in parallel.

| Work area | Expected outcome |
| --- | --- |
| Foundation and interface | A locally runnable monorepo, responsive web application, backend, Brazilian Portuguese and English interface, and independent language and country selection. |
| Identity and entry | Guests join without registration. One age confirmation covers all three modes. Only Administrators sign in with an email address and password. |
| Matchmaking and chat | Queues that respect reciprocal country choices and mode, one-to-one conversations, a Next button, shared chat, and regular or view-once photos and videos. |
| Voice, video, and recording | Calls with chat, complete audio and video as applicable to the mode, compressed HD video recordings, and upload to S3. |
| Moderation and review | Reporting during the conversation and for ten minutes after it ends, history review, access logs, and progressive global bans with reversal and early unbanning. |
| Installation and launch | Reproducible self-hosting, queues and recording under concurrent use, privacy and age assurance validation, and preparation for the first public release. |

The local build uses PostgreSQL for Guest Identity and age confirmation, and Redis for live presence and matchmaking. Hosting for the official instance remains an open design decision.

## Decision records

- [Matchmaking by country room](adr/0001-matchmaking-by-country-room.md)
- [Complete conversation history for moderation](adr/0002-conversation-history-for-moderation.md)
- [Progressive bans with review](adr/0003-progressive-bans-with-review.md)
- [Guest identity and abuse signals](adr/0004-guest-identity-and-abuse-signals.md)
- [Ollu.tv glossary](../GLOSSARY.md)
