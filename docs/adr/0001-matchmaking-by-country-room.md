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
