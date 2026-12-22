# Ollu.tv

Ollu.tv connects people for conversations in [Country Rooms](docs/adr/0001-matchmaking-by-country-room.md). See the [product overview](docs/product-overview.md) and [roadmap](docs/roadmap.md) for the planned experience.

## Local development

Use Docker with the Compose plugin and Nub 0.10.0. Install the pinned Nub release with npm or [mise](https://nubjs.com/docs).

```sh
npm install --global @nubjs/nub@0.10.0
# Or, if you use mise
mise use --global nub@0.10.0
```

From the repository root, install the Node version in `.nvmrc`, install the workspace dependencies, and copy the development environment files.

```sh
nub node install
nub install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up --detach --wait postgres
nub run dev
```

Open [Ollu.tv](http://127.0.0.1:3000/). Turborepo 2.11.17 starts the Next.js web app and the NestJS API. Nub watch reloads the API when its source changes.

| Service | Local address |
| --- | --- |
| Web | `http://127.0.0.1:3000` |
| API | `http://127.0.0.1:3001` |
| PostgreSQL | `127.0.0.1:54329` |

The local Compose network uses `10.245.112.0/28` to avoid relying on Docker's automatic subnet pool. If that subnet overlaps a network on your machine, set `OLLU_DOCKER_SUBNET` to an unused private CIDR in your shell or the repository root `.env` before starting Compose.

The browser requests the Country Room suggestion directly from `NEXT_PUBLIC_API_URL`. Set the API's `WEB_ORIGIN` to the origin you use to open the web app. Use `127.0.0.1` in both places with the provided setup.

## Country Room suggestions

Leave the geolocation settings empty to use the default Brazil suggestion. The visitor can choose Brazil or the United States regardless of the suggestion.

The API resolves the visitor from the connection address by default. Behind reverse proxies, set `TRUSTED_PROXIES` in `apps/api/.env` to the comma-separated IP addresses or CIDRs of the forwarding hops you operate. The public ingress must replace client-supplied forwarding headers and each subsequent trusted hop must preserve the chain. Express walks back from the socket to the first untrusted address in `X-Forwarded-For`. See the [Express proxy setup guide](https://expressjs.com/en/guide/behind-proxies/).

To use Cloudflare visitor headers, set `CLOUDFLARE_TRUSTED_PROXIES` to the addresses or CIDRs of the immediate peers on a dedicated Cloudflare ingress path. Protect that path with a private origin behind a Cloudflare Tunnel or zone- or hostname-specific Authenticated Origin Pulls. Cloudflare address ranges are shared by multiple zones. If another proxy sits between Cloudflare and the API, restrict it to your authenticated Cloudflare ingress and have it control the visitor headers it sends. Enable Cloudflare's Add visitor location headers transform for `CF-IPCountry` and leave Pseudo IPv4 overwrite disabled to preserve IPv6 addresses. See the [Cloudflare HTTP header guide](https://developers.cloudflare.com/fundamentals/reference/http-headers/).

Set `IPINFO_TOKEN` in the API's secret environment to enable IPinfo Lite. When Cloudflare provides no trusted ISO 3166-1 alpha-2 country code, the API can send the resolved public IP to IPinfo over HTTPS with a one-second deadline. Set `NEXT_PUBLIC_IPINFO_ATTRIBUTION=true` in the web environment and rebuild the web app when enabling IPinfo Lite so the entry screen displays the required credit. See the [IPinfo Lite setup and attribution guide](https://support.ipinfo.io/hc/en-us/articles/34121895556242-Legacy-Free-API-vs-IPinfo-Lite).

The API returns only the suggested room code for this request. Keep `Cache-Control: private, no-store` on `/country-room/suggestion` through any load balancer, reverse proxy, or CDN.

## Verification

Run build, lint, and the separate TypeScript check from the repository root.

```sh
nub run build
nub run lint
nub run typecheck
```

With PostgreSQL and the dev apps running, check the API responses and run the readiness tests.

```sh
curl -i http://127.0.0.1:3001/country-room/suggestion
curl -i http://127.0.0.1:3001/health/ready
nub run test:readiness
```

The suggestion returns `{"countryRoom":"BR"}` in the default setup. The readiness endpoint returns HTTP 200 with `{"status":"ready"}` when Drizzle can run a query. To check the unavailable response, stop PostgreSQL with `docker compose stop postgres` and repeat the readiness request. It returns HTTP 503 with `{"status":"unavailable"}`. Restore PostgreSQL with `docker compose up --detach --wait postgres`.

With the dev apps running, install Chromium once and run the browser smoke tests.

```sh
nub run --filter @ollu/web install:browser
nub run test:browser
```

Stop the dev apps with Ctrl+C before running the country suggestion suites. The browser suite starts its own copy of the web app and API. These suites run without a live provider token or database.

```sh
nub run test:country-room
nub run test:browser:country-room
```

The HTTP suite supplies controlled connection and IPinfo fixtures. The Chromium suite starts the real web app and API on loopback ports 3410 and 3411, uses synthetic Cloudflare headers, and checks the room suggestion and IPinfo credit. Install Chromium with the command above first.

Run `docker compose down` to stop PostgreSQL and remove the project's containers and network. The local database volume persists.
