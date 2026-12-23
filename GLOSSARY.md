# Ollu.tv

Ollu.tv connects strangers for text, voice, or video conversations in country rooms. Everyone joins conversations as a guest.

## Conversations

**Country Room**

The country or territory a person wants their conversation partner to be in. A destination becomes selectable when at least one online **Guest** has an **Origin** there. A match requires both people to choose each other's estimated country and the same **Mode**.

**Origin**

The server's estimate of a person's current location from their IP address. Choosing a **Country Room** leaves the estimate unchanged. An unknown **Origin** contributes no country to the selector.

**Interface Language**

The language of the interface, chosen independently of the **Country Room**. The initial options are Brazilian Portuguese and English.

**Search**

An active request from a **Guest** to find a partner in the chosen **Country Room** and **Mode**. Selecting a country on the homepage updates the preview. Selecting a different available country while waiting starts a new **Search** in the same **Mode**, resetting the queue position and timer.

**Reservation**

The temporary, exclusive hold on two compatible **Guests** while their controlling tabs respond automatically.

**Match**

A pair confirmed after both tabs respond to a **Reservation**. A **Match** counts toward recent partners even if no **Conversation** takes place.

**Conversation**

A one-to-one interaction between people who chose each other's country and the same **Mode**. Voice and video conversations include a text chat.

**Mode**

The choice of Text, Voice or Video for a **Search** or **Conversation**. A **Match** requires the same **Mode** and reciprocal country choices.

**Call Recording**

A complete recording of both participants' audio in a voice **Conversation** or both participants' audio and video in a video **Conversation**.

**Conversation History**

The messages and media exchanged during a **Conversation**, including the **Call Recording** when available.

**View-once Media**

A photo or video sent in chat that the recipient can open once. An **Administrator** can reopen it in the **Conversation History**, where it is labeled as view-once.

## Access

**User**

A person who uses Ollu.tv as a **Guest** or an **Administrator**.

**Guest**

A person who uses Ollu.tv with a **Guest Identity**, without signing in to an **Account** or providing an email address.

**Guest Identity**

A server-issued UUID that links a **Guest** to their 18+ confirmation, recent Matches, Conversations, Reports, Bans and Appeals. Each visitor profile in the dashboard represents one Guest Identity. Different identities can share a browser fingerprint.

**Browser key**

A server-issued value kept in the browser’s local storage. If the Guest cookie is missing, the server can recognize the same **Guest Identity** using this key together with a matching fingerprint.

**Account**

An identity reserved for administrative access. An **Administrator** signs in with an email address and password.

**Administrator**

A person with an **Account** authorized to review **Reports**, **Appeals** and **Conversation History**, and to issue or lift **Bans**.

## Moderation

**Report**

A notice a participant submits to moderation about the other person's conduct in a **Conversation**.

**Ban**

A restriction on access to all **Country Rooms** and **Modes**, for a fixed period or indefinitely.

**Appeal**

A **Guest** request for an **Administrator** to review an active **Ban**. Submitting an Appeal leaves the Ban in effect.

**Ban Reversal**

An administrative correction of a **Ban** issued in error, which removes that ban from the escalation count.

**Early Unban**

An administrative action that ends a **Ban** before it expires and keeps that ban in the escalation count.
