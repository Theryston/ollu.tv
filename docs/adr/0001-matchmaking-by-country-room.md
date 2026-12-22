# Matchmaking by country room

The Country Room specifies where the other person should be. Two people are compatible when each selects the other's estimated country and both choose the same Mode. Grouping people solely by their selection would pair visitors who want different things and separate people looking for each other.

| First visitor · origin → target | Second visitor · origin → target | Compatible in the same Mode |
| --- | --- | --- |
| Brazil → United States | United States → Brazil | Yes |
| Brazil → Brazil | Brazil → Brazil | Yes |
| Brazil → Brazil | United States → Brazil | No |
| Brazil → United States | Brazil → United States | No |

The server estimates each person's Origin independently of their selection and Interface Language. Changing the target leaves the Origin unchanged. A country estimate is sufficient for compatibility. An unknown Origin or a country unavailable in the selector prevents a reciprocal choice.

The globe previews this rule before entry. Its arcs illustrate compatible activity. Browsing leaves the visitor outside the queue.
