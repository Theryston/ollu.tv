# Ollu.tv

Ollu.tv connects people for conversations in [Country Rooms](docs/adr/0001-matchmaking-by-country-room.md). See the [product overview](docs/product-overview.md) and [roadmap](docs/roadmap.md) for the planned experience.

## Local development

Use Docker with the Compose plugin and Nub 0.10.0. Install the pinned Nub release with npm or [mise](https://nubjs.com/docs).

```sh
npm install --global @nubjs/nub@0.10.0
# Or, if you use mise
mise use --global nub@0.10.0
```

For a fresh checkout, run these commands from the repository root. Keep any existing local environment files.

```sh
nub node install
nub install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
nub run db:up
nub run dev
```

Open [Ollu.tv](http://127.0.0.1:3000/). The root redirects to [English](http://127.0.0.1:3000/en) or [Brazilian Portuguese](http://127.0.0.1:3000/pt-br) using the locale cookie and browser preferences. The home page remembers the selected Country Room and Mode independently of Interface Language. The entry dialog shows the selection and age confirmation. Matchmaking is still pending, so continuing displays an availability notice.

For later sessions, `nub run db:up` starts PostgreSQL and applies pending migrations to the configured `DATABASE_URL`. Use the local URL from [the API example](apps/api/.env.example) for development. Run `nub run dev` to start Next.js and NestJS with automatic reload.

| Service | Local address |
| --- | --- |
| Web | `http://127.0.0.1:3000` |
| API | `http://127.0.0.1:3001` |
| PostgreSQL | `127.0.0.1:54329` |

The local Compose network uses `10.245.112.0/28` to avoid relying on Docker's automatic subnet pool. If that subnet overlaps a network on your machine, set `OLLU_DOCKER_SUBNET` to an unused private CIDR in your shell or the repository root `.env` before starting Compose.

The [API configuration](apps/api/src/config/config.module.ts) validates the database URL, listener address, proxy settings, and allowed web origin at startup. The web app reads `NEXT_PUBLIC_API_URL` at build time. Set `WEB_ORIGIN` to the exact origin used in the browser. Keep the provided loopback addresses consistent.

## Building a feature

| Location | Responsibility | Example |
| --- | --- | --- |
| `packages/contracts` | Public JSON schemas and inferred TypeScript types shared by the API and web | [Country Room suggestion](packages/contracts/src/index.ts) |
| `apps/api/src/modules/<feature>` | Nest controller, one service per action, module-owned schema and repository | [Country Room module](apps/api/src/modules/country-room/country-room.module.ts) |
| `apps/web/src/features/<feature>` | Client interactions, TanStack Query options and mutations, feature components | [Country Room query](apps/web/src/features/country-room/suggestion.ts) |
| `apps/web/src/app/[locale]` | Localized routes and layouts | [Locale layout](apps/web/src/app/%5Blocale%5D/layout.tsx) |

Start with an observable outcome and its acceptance criteria. Define the contract once, implement the API action, then consume it in the web feature. For conventions, see the [project rules](AGENTS.md), [API rules](apps/api/AGENTS.md), [web rules](apps/web/AGENTS.md), and [Signal design](apps/web/DESIGN.md).

## Database migrations

Define each table in a feature's `*.schema.ts` using [recordColumns()](apps/api/src/modules/database/record-columns.ts). Add the table to the [relational schema](apps/api/src/modules/database/database.module.ts). Run `nub run db:generate`, review the SQL and metadata in `apps/api/drizzle/`, and apply it with `nub run db:migrate`. Keep changes to applied schemas in new migrations.

Drizzle generates UUIDv7 identifiers on insert and sets `updated_at` on update. The [Users repository](apps/api/src/modules/users/users.repository.ts) defines visibility and deletion. The same pattern works for future tables without registering views or triggers.

| Repository call | Effect |
| --- | --- |
| `findById(id)` | Returns an active User or `undefined`. |
| `findById(id, "deleted")` | Returns an archived User or `undefined`. |
| `findById(id, "all")` | Includes either state. |
| `delete(id)` | Sets `deleted_at` once. Repeating the operation leaves the timestamp unchanged. |
| `restore(id)` | Clears `deleted_at` for an archived User. |
| `hardDelete(id)` | Permanently removes the matching User in either state. |

Direct Drizzle queries see all rows and `db.delete()` performs a physical delete. Use repository methods from application services. No HTTP route exposes these User operations.

## Country Room suggestions

Leave geolocation settings empty to use the default Brazil suggestion. The browser requests a suggestion when the visitor has no saved Country Room. A manual selection takes precedence over a late response.

The API resolves the visitor from the connection address by default. Behind reverse proxies, set `TRUSTED_PROXIES` in `apps/api/.env` to the comma-separated IP addresses or CIDRs of the forwarding hops you operate. The public ingress must replace client-supplied forwarding headers and each subsequent trusted hop must preserve the chain. Express walks back from the socket to the first untrusted address in `X-Forwarded-For`. See the [Express proxy setup guide](https://expressjs.com/en/guide/behind-proxies/).

To use Cloudflare visitor headers, set `CLOUDFLARE_TRUSTED_PROXIES` to the addresses or CIDRs of the immediate peers on a dedicated Cloudflare ingress path. Protect that path with a private origin behind a Cloudflare Tunnel or zone- or hostname-specific Authenticated Origin Pulls. Cloudflare address ranges are shared by multiple zones. If another proxy sits between Cloudflare and the API, restrict it to your authenticated Cloudflare ingress and have it control the visitor headers it sends. Enable Cloudflare's Add visitor location headers transform for `CF-IPCountry` and leave Pseudo IPv4 overwrite disabled to preserve IPv6 addresses. See the [Cloudflare HTTP header guide](https://developers.cloudflare.com/fundamentals/reference/http-headers/).

Set `IPINFO_TOKEN` in the API's secret environment to enable IPinfo Lite. When Cloudflare provides no trusted ISO 3166-1 alpha-2 country code, the API can send the resolved public IP to IPinfo over HTTPS with a one-second deadline. When enabling this provider, set `NEXT_PUBLIC_IPINFO_ATTRIBUTION=true` before building the web app to display the credit in the footer. See the [IPinfo Lite setup and attribution guide](https://support.ipinfo.io/hc/en-us/articles/34121895556242-Legacy-Free-API-vs-IPinfo-Lite).

The API returns only the suggested room code for this request. Keep `Cache-Control: private, no-store` on `/country-room/suggestion` through any load balancer, reverse proxy, or CDN.

## Verification

Run `nub run check` with the local PostgreSQL instance migrated. It checks migration metadata, runs ESLint, checks TypeScript, runs the API and web tests, and builds both apps. The database lifecycle test uses a rolled-back transaction. Run `nub run test` for just the Node suites.

For browser tests, stop any local Next.js dev server for this checkout. Install Chromium once, then run Playwright.

```sh
nub run --filter @ollu/web install:browser
nub run test:browser
```

Playwright starts the API and web app on loopback ports 3411 and 3410. It checks both locales, theme preferences, desktop and mobile layouts, and cross-origin Country Room suggestions using synthetic headers. Set `PLAYWRIGHT_BASE_URL` to check the UI on an already running instance. That mode skips the local cross-origin fixtures.

With `nub run dev` running, check the two HTTP endpoints directly.

```sh
curl -i http://127.0.0.1:3001/country-room/suggestion
curl -i http://127.0.0.1:3001/health/ready
```

The default suggestion is `{"countryRoom":"BR"}`. Readiness returns HTTP 200 with `{"status":"ready"}` when the database responds and HTTP 503 with `{"status":"unavailable"}` otherwise.

Run `docker compose down` to stop PostgreSQL and remove the project's containers and network. The local database volume persists.
