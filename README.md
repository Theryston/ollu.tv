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

The browser requests the Country Room suggestion directly from `NEXT_PUBLIC_API_URL`. Set the API's `WEB_ORIGIN` to the origin you use to open the web app. Use `127.0.0.1` in both places with the provided setup.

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

Stop the dev apps with Ctrl+C. Run `docker compose down` to stop PostgreSQL and remove the project's containers and network. The local database volume persists.
