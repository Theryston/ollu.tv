# Matchmaking by country room

The Country Room specifies where the other person should be. Two people are compatible when each selects the other's estimated country and both choose the same Mode. Grouping people solely by their selection would pair visitors who want different things and separate people looking for each other.

| First visitor · origin → target | Second visitor · origin → target | Compatible in the same Mode |
| --- | --- | --- |
| Brazil → United States | United States → Brazil | Yes |
| Brazil → Brazil | Brazil → Brazil | Yes |
| Brazil → Brazil | United States → Brazil | No |
| Brazil → United States | Brazil → United States | No |

The server estimates each person's Origin from their IP address, independently of their selection and Interface Language. Changing the target leaves the Origin unchanged. A country estimate is sufficient for compatibility. An unknown Origin cannot support a reciprocal choice.

## Country availability

Each of the [249 ISO 3166-1 countries and territories](../../packages/contracts/src/country-room.ts) becomes selectable when at least one online Guest has a known Origin there. The viewer counts, and all Modes and targets contribute. For example, a Guest in Japan who selects Brazil and Voice makes Japan available to everyone. A visitor in Brazil who selects Japan and Text still has zero compatible Guests there until someone in Japan chooses Brazil and Text.

When the last Guest in a country leaves, the country stays available through the 30-second reconnect grace period. After expiry, remove it from new choices. Keep an existing selection visible with zero visitors there. The server checks availability again when changing targets.

The globe highlights available countries. Arcs illustrate reciprocal choices between compatible Guests in different cities. Browsing leaves the visitor outside the queue.

During a Search, including a wait for a new partner, the controlling Guest can select another available country directly on the globe. A change ends the previous Search and starts a fresh one with the same Origin and Mode, resetting the queue position and timer. Selecting the current country, manipulating the camera or touching inactive land preserves the Search. A Reservation or confirmed Match keeps its original target.

## Queue order

An online Guest may be browsing or already matched. For a [Search](../../GLOSSARY.md), the server requires access, a confirmed 18+ declaration, a known Origin and a responsive controlling tab. Start and Next can use an existing selection even when its count falls to zero. A Match requires two distinct Guest Identities actively searching with reciprocal choices in the same Mode.

Once the server accepts a [Report](../product-overview.md#reporting-a-conversation), exclude the two Guest Identities from new Matches with each other for 24 hours across all Country Rooms and Modes. Apply this before ranking candidates and recheck before confirming a Reservation. The repeat rule below cannot override this exclusion. Reporting an earlier Conversation preserves a different confirmed Match, even between the same Guests.

1. Prefer new partners on both sides. Count a pair as recent if either Guest has the other among their last ten confirmed Matches in the past 24 hours, across all Modes. This record is separate from Conversation History.
2. Draw randomly among eligible new partners who entered within two seconds of the longest-waiting candidate. Compare existing arrival times so a sole candidate can match immediately. Only participants passed over in a draw accrue a loss. After two losses, give them priority at their next eligible opportunity, earliest entry first.
3. Allow a repeat after both Guests have been available together for 15 continuous seconds without a new alternative for either. Recheck automatically when the wait expires. Prefer the least recently met partner among eligible repeats.

## Reservation and recovery

One Guest Identity can have one Search, Reservation or Match at a time. Only one tab controls it. Transferring control preserves the queue position or pair. A Reservation gives both controlling tabs up to five seconds to acknowledge automatically. Confirm as soon as both respond and remain eligible. A failed Reservation restores the responsive Guest's original position and adds no recent Match.

A Guest who stops responding becomes ineligible immediately on detection. Allow 30 seconds to reclaim a queue position or 15 seconds to recover a confirmed pair. These windows are independent of online presence. A city change preserves queue position. A changed or unknown country ends a pending Search and requires a fresh Start. Keep the approximate destination fixed for a confirmed pair and check Origin again on Next. Loss of access ends participation and gives a matched partner the ordinary departure notice.

When a partner leaves, chooses **Next** or fails to recover the Match in time, the remaining Guest's controlling tab immediately submits a fresh Start with the same Country Room and Mode. The usual access, Origin and recent partner checks apply. The Guest can cancel the new Search or retry if Start fails. **Leave** returns the Guest who chose it to the homepage.
