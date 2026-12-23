# Ollu.tv

## Language

Use English for all project content and generated outputs, including documentation, file and directory names, code and identifiers, comments, tests, logs, and repository communications such as commit messages, issues, and pull requests.

Use the target language for translations and localized strings managed through internationalization (i18n).

Reply to the user in the language they use in direct conversation. The same English and localization rules apply to any deliverables produced during that conversation.

## Product rules

Read the [glossary](GLOSSARY.md) and the relevant decisions before changing a flow. Use the [product overview](docs/product-overview.md) for acceptance criteria and the [roadmap](docs/roadmap.md) for sequencing. The roadmap describes planned work. Verify implemented behavior in the code and tests.

- **Entry and matchmaking.** Keep Interface Language independent of Country Room. Location supplies an editable suggestion. Offer a country as a new target when at least one online Guest has that Origin, across all Modes and targets. Changing the target preserves the visitor's Origin. Require the same Mode and reciprocal country choices for preview arcs and matchmaking. Apply the 18+ entry requirement to each Mode. [Matchmaking decision](docs/adr/0001-matchmaking-by-country-room.md)
- **Identity.** The server issues Guest Identity and checks access. Guests enter without registration, an email address or an invitation. IP addresses and fingerprints are abuse signals. Reserve Accounts for Administrators who sign in with an email address and password. Require Administrator privileges for `/admin` and its API. [Identity decision](docs/adr/0004-guest-identity-and-abuse-signals.md)
- **Moderation.** Accept [Reports](docs/product-overview.md#reporting-a-conversation) during each Conversation and for ten minutes after it ends. End only the reported Match after saving. Exclude the pair from new Matches for 24 hours. Bans apply across rooms and modes. Preserve the distinction between reversal and early unban. [Escalation rules](docs/adr/0003-progressive-bans-with-review.md)
- **History.** Enforce view-once access for the recipient and log each administrative review. Consult the [history decision](docs/adr/0002-conversation-history-for-moderation.md) and [requirements before real participants](docs/product-overview.md#before-testing-with-real-participants) for recording, retention, deletion, and age assurance.

## Planning and delivery

- Scope a change to a user outcome. Identify who can act, the expected result, failure cases, and how to verify them. Deliver the smallest independently testable flow across the affected layers.
- Track issues and specs in GitHub Issues for `Theryston/ollu.tv`. For tracker work, follow the [issue conventions](docs/agents/issue-tracker.md) and [five triage labels](docs/agents/triage-labels.md). Include acceptance criteria and blockers. Keep unrelated changes separate. Publish only when requested.
- When a product decision changes, update its source and affected tests together. Follow the [domain documentation rules](docs/agents/domain.md) for new terms, decisions, and conflicts.
- In a PR, link the issue when available, summarize behavior and verification, identify migration or configuration steps, and include desktop and mobile evidence for UI changes.

## Code boundaries

- Follow the [API rules](apps/api/AGENTS.md) for NestJS and persistence, and the [web rules](apps/web/AGENTS.md) for Next.js and UI. Keep business decisions in the API. Both apps consume [shared HTTP contracts](packages/contracts/src/index.ts).
- Define public JSON shapes with Zod and infer TypeScript types. Keep contracts portable across Node and the browser. Group new schemas by feature, export them from the package entry point, and keep database rows, credentials, and framework imports inside their app.
- Keep code close to its feature. Extract shared code when consumers have the same behavior and reason to change. Add dependencies for concrete needs with Nub and include the resulting `nub.lock`. Keep runtime settings in the owning app's example environment file with safe defaults.
- Use strict TypeScript. Narrow unknown input before use. Test observable behavior, including invalid input and failure paths. Add a regression test when fixing a bug.

## Verification

Follow the [local setup](README.md#local-development). Run `nub run check` for code changes and `nub run test:browser` for UI, routing, or cross-origin changes. Report what ran, any failures, and remaining assumptions.
