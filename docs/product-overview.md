# Ollu.tv product overview

This overview describes the first public release. The [local build](../README.md#local-development) supports chat and recorded calls with synthetic Guests and media. Guests can report Conversations in every Mode and appeal active Bans. Administrators can review visitor profiles, Conversation History, Reports and Appeals and manage Bans. The [roadmap](roadmap.md) tracks what remains before release.

## User experience

Starting a conversation with a stranger should take only a few choices. A person selects a country where they want to meet someone and a mode. Both people must choose each other's estimated country and the same mode. They can leave and look for another conversation at any time. The interface should feel familiar to people who use random chat services, with a light, polished visual identity.

- **Text** lets participants exchange messages, photos, and videos. Photos and videos can be regular or view-once.
- **Voice** provides an audio call with the same chat alongside it.
- **Video** provides an audio and video call with the same chat alongside it.

The first public release is for people aged 18 and over. All participants join as Guests without registration, an email address or an invitation. They can choose Brazilian Portuguese or English independently of the Country Room. All Modes require age confirmation before entry.

The country menu and globe support all 249 ISO 3166-1 countries and territories. Visitors can choose a country with at least one person online there, including themselves. Clicking or tapping an active country updates the menu and focuses the globe. [Availability and compatibility](adr/0001-matchmaking-by-country-room.md#country-availability) are separate. A country can be available even when nobody there has chosen the visitor's country and mode.

## Matchmaking

Each time a Guest chooses **Start chatting**, the server checks access before the globe expands. A banned Guest stays on the homepage and can [appeal the Ban](#appealing-a-ban). A Guest without a saved age confirmation must confirm they are 18 or older. The server saves the declaration once per Guest Identity and checks it in every Mode. If the Guest dismisses the prompt or the server cannot save the declaration, they stay on the homepage. **Safety** explains history, recording and same-browser recognition.

An unknown Origin prevents matching. Guests can browse and request a fresh estimate through **Try again**. Choosing a destination leaves the Origin unchanged. On a direct local development connection, **Set test location** opens [the simulator](../README.md#simulate-presence-locally) so the developer can choose an Origin for that connection.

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

The local build supports Reports, audited history review, manual and automatic Bans, and Appeals.

### Reporting a Conversation

Offer **Report** in Text, Voice and Video. On the homepage and during a Search, show **Report a recent conversation** while an eligible Conversation exists.

- During a Search, opening the dialog cancels the Search. Explain the loss of queue position and offer to resume at the back of the queue on close.
- During a call, keep audio and video settings unchanged and controls accessible. Make clear that the call continues while the dialog is open.
- Omit Conversations the Guest already reported. List the current Conversation first, then eligible Conversations that ended within the last ten minutes, newest first. Show one row per Conversation, even for repeat partners. Show the partner's country and available city as seen during that Conversation, Mode, time and duration. Keep recordings out of the picker.
- Ask the Guest to select a Conversation and a reason, optionally add a comment of up to 2,000 characters and explicitly submit. Offer seven reasons — nudity or sexual content, suspected underage participant, harassment or discrimination, violence or threats, spam or scams, exposure of personal information, and other.

On submission, the server verifies participation, identifies the other Guest from the selected Conversation and checks its own clock. Each Conversation has its own ten-minute window from its end. If it ends while the dialog is open, preserve the selection and text. Explain an expired window and reject the submission. Opening the dialog never extends the deadline.

Save at most one Report per reporting Guest Identity per Conversation. Link both Guest Identities and the Conversation History. Confirm success and allow retries after a failure without duplicating the Report. A failed save must leave an active Match intact.

If the saved Report concerns the active Conversation, end that Match, return the reporter home and send the other Guest through the usual departure and Search flow without disclosing the Report. Reporting an earlier Conversation preserves the current one. Every accepted Report [excludes the pair from new Matches for 24 hours](adr/0001-matchmaking-by-country-room.md#queue-order), including when the same two Guests are already in a different Conversation.

### Administrator access and queue

Only Administrators have Accounts. They sign in with an email address and password. The server verifies that the signed-in Account has Administrator privileges before granting access to `/admin` or its API.

The installation operator manages individual Accounts through a [local command](../README.md#administrator-access). [Administrator sessions](adr/0004-guest-identity-and-abuse-signals.md#administrator-access) use a five-minute access JWT and a single-use refresh token in separate HttpOnly cookies. Sessions expire after 30 minutes of inactivity or 12 hours total. A password reset or Account deactivation revokes all sessions for that Account immediately.

The dashboard opens **Visitors**. Its header links to three separate pages. Each detail page has its own URL, and sign-in returns the Administrator to the requested page.

| Page | What the Administrator can review |
| --- | --- |
| **Visitors** | Search and filter Guest Identities. Open a profile to see age confirmation, Ban status and expiry, Conversations, Reports sent and received, and a link to Ban history and actions. |
| **Reports** | Review the reason, comment, submission time, both participants, Conversation reference and possible shared signals. Open the Report to follow links to either profile or the Conversation. |
| **Appeals** | Review pending requests for active Bans, oldest first. Select a request to open the affected visitor’s profile. |

Opening a queue does not retrieve private messages, attachments or recordings. Opening the Conversation starts an audited review.

### Visitor filters

Search by all or part of the Guest UUID and filter by Ban status. **Advanced filters** groups the remaining criteria. The list URL preserves applied filters across reloads. Administrators can remove a single criterion or clear the filters together.

- **Conversations.** Choose Text, any call, Voice or Video. Calls require positive elapsed time. A duration threshold requires more than the selected number of minutes in one call, excluding setup and pauses. Reconnection carries elapsed time forward. Text has no call duration.
- **Media sent.** Choose any media, View-once Media, photos or videos. Only media sent by the visitor counts.
- **Location.** Match the visitor’s country or exact city name, ignoring case, using the saved Conversation snapshot. A missing snapshot cannot satisfy a location filter.
- **Moderation and entry.** Filter by Reports sent or received and by whether the Guest confirmed their age.

Mode, call duration, media and location must match the same Conversation. For example, a visitor who sent a photo in Text and later made a video call without sending media does not match **Video** plus **Photos**. Report and age filters apply to the visitor across Conversations.

### Review and decisions

An authorized Administrator must be able to review messages, recordings and labeled View-once Media in any Guest's Conversation History. Each history, attachment and recording request logs the Administrator, Conversation, type of access and timestamp. Media requests also record the item ID. The product preference is to disclose this access in the terms of use. The official instance starts with one administrator, who intends to consult conversation history only in serious cases.

An Administrator can act on the first Report or directly from a visitor profile. A manual Ban applies across all Country Rooms and Modes until a chosen date and time or indefinitely. Each decision records the Guest Identity, Administrator, timestamp, reason and applicable expiry. An Early Unban restores access. A Ban Reversal corrects a mistake. Only automatic Bans count toward escalation.

The [automatic Ban policy](adr/0003-progressive-bans-with-review.md#automatic-escalation) requires three new eligible Reports from distinct people against the same Guest within 30 days. Count server-accepted Reports unless reporter independence is uncertain. Missing or overlapping fingerprints hold the affected Reports for review. An Administrator can confirm a distinct reporter or exclude the Report on its detail page. Confirming the third reporter can immediately trigger a Ban.

The first automatic Ban lasts 24 hours, the second seven days and subsequent Bans indefinitely. Expiry and Early Unban preserve the step. Ban Reversal removes it. Each new round requires fresh Reports, even after reversal. Ban history links each automatic decision to the three Reports that triggered it.

### Appealing a Ban

The homepage dialog shows the local expiry date and time or an indefinite Ban. A Guest can choose **Appeal ban**, optionally add up to 600 characters and choose **Send appeal**. The dialog shows a receipt after submission. [One Appeal per active Ban](adr/0003-progressive-bans-with-review.md#appeals) is allowed, including after identity recovery. The Ban remains in force during review. Expiry, Early Unban or Ban Reversal removes the request from the queue. Access resumes on the next successful check.

## Guest identity

One visitor profile represents one server-issued Guest Identity. A valid cookie preserves that identity across fingerprint changes. After cookie loss, [same-browser recovery](adr/0004-guest-identity-and-abuse-signals.md#same-browser-recovery) requires both a server-issued key in local storage and a matching fingerprint within 30 days. Clearing all site data removes the key. Separate browsers with identical fingerprints can have separate profiles.

At Search start and on **Next**, [abuse checks](adr/0004-guest-identity-and-abuse-signals.md#fingerprint-signals) flag possible repeat abuse and overlapping reporters. A missing signal allows entry. A shared signal alone cannot merge profiles or transfer a Ban. Uncertain reporter independence requires review before automatic escalation. Temporary IP limits apply separately to new Guest Identities, Search starts and failed Administrator sign-ins. [FingerprintJS](https://github.com/fingerprintjs/fingerprintjs) · [FingerprintJS license](https://github.com/fingerprintjs/fingerprintjs/blob/master/docs/licensing.md) · [IP address sharing, RFC 6269](https://datatracker.ietf.org/doc/html/rfc6269)

## Distribution and data

The [monorepo](../README.md#local-development) contains the Next.js web app, NestJS API and shared contracts. The open-source release must support self-hosting with independent moderation and data. The [history decision](adr/0002-conversation-history-for-moderation.md) requires complete recordings of both participants' transmitted audio in Voice and both audio and video in Video. The product preference is to retain history without automatic expiration and disclose recording in the terms of use. The policy for real user data still requires validation.

Locally, PostgreSQL stores Conversation History and private references to files in S3-compatible storage. Self-hosted LiveKit and Egress record Voice as audio and Video as a compressed 720p picture with both participants side by side and chat outside the frame. The [Conversation checks](conversation-acceptance.md) exercise real matchmaking with synthetic media. A separate [recording check](local-recording.md) measures two simultaneous calls outside matchmaking. Speech quality and sustained capacity still need validation. [LiveKit Egress](https://docs.livekit.io/transport/self-hosting/egress/) · [Recording destinations](https://docs.livekit.io/transport/media/ingress-egress/egress/outputs/)

## Before testing with real participants

Review notice, access, retention and deletion for saved Reports, Appeal notes, review logs, Ban decisions, Conversation location snapshots, local browser keys, recognition bindings and [Search signals](../README.md#search-signals). Review collection at session opening, including before the first Search. Expiring Redis data after 30 days leaves historical records in PostgreSQL.

Review how the service estimates origin from IP addresses, including any transfers to location providers. Guests can see city and country totals from the first person in a group. Even a single visitor's estimated city may be visible. Review the notice, the precision of public markers and the lifetime of temporary location data before enabling this feature for real participants.

Validate the rules for audio and video recording where participants are physically located. The country room is a matchmaking preference. Also validate the lawful basis for processing, the need for retention, deletion, and the storage location. Brazil's LGPD calls for deletion once processing ends, subject to exceptions for retention. California and Florida have their own rules for consent to record communications. [LGPD, Articles 6, 15, 16, and 33](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [California, Section 632](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=PEN&sectionNum=632.) · [Florida, Section 934.03](https://www.flsenate.gov/Laws/Statutes/2025/934.03)

Validate that the entry flow meets applicable age assurance requirements. In Brazil, Article 9 of the Digital Child and Adolescent Statute prohibits relying on self-declaration alone in the situations it covers. [Digital Child and Adolescent Statute, Article 9](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/l15211.htm) · [ANPD age assurance guidance](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-sobre-mecanismos-de-afericao-de-idade-e-estende-prazo-para-plataformas-se-adaptarem-a-implantacao-dessas-solucoes)

## Work areas

All work areas are part of the first public release. The [roadmap](roadmap.md) sets out the build order, expected outcomes, and work that can proceed in parallel.

| Work area | Expected outcome |
| --- | --- |
| Foundation and interface | A locally runnable monorepo, responsive web application, backend, Brazilian Portuguese and English interface, and independent language and country selection. |
| Identity and entry | Guests join without registration and can recover the same identity after cookie loss on a recognized browser. One age confirmation covers all three Modes. Only Administrators sign in with an email address and password. Guests can submit Reports and Administrators can see the queue. |
| Matchmaking and chat | Queues that respect reciprocal country choices and mode, one-to-one conversations, a Next button, shared chat, and regular or view-once photos and videos. |
| Voice, video, and recording | Calls with chat, complete audio and video as applicable to the mode, compressed HD video recordings, and upload to S3. |
| Moderation and review | Visitor filters, audited Conversation History, Appeals and global Bans with reversal and early unbanning. Three eligible reporters trigger automatic escalation. |
| Installation and launch | Reproducible self-hosting, queues and recording under concurrent use, privacy and age assurance validation, and preparation for the first public release. |

The local build uses PostgreSQL for Guest Identity and age confirmation, and Redis for live presence and matchmaking. Hosting for the official instance remains an open design decision.

## Decision records

- [Matchmaking by country room](adr/0001-matchmaking-by-country-room.md)
- [Complete conversation history for moderation](adr/0002-conversation-history-for-moderation.md)
- [Progressive bans with review](adr/0003-progressive-bans-with-review.md)
- [Guest identity and abuse signals](adr/0004-guest-identity-and-abuse-signals.md)
- [Ollu.tv glossary](../GLOSSARY.md)
