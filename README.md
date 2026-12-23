# Ollu.tv

Ollu.tv connects people for conversations in [Country Rooms](docs/adr/0001-matchmaking-by-country-room.md). The local build supports chat in Text, Voice and Video, with recorded calls in Voice and Video. Guests can [report a Conversation](#report-a-conversation) in any Mode and appeal an active Ban. Administrators can [find visitors, review Reports, Appeals and Conversation History, and manage Bans](#administrator-access). See the [product overview](docs/product-overview.md) and [roadmap](docs/roadmap.md) for release plans.

## Local development

Use Docker with the Compose plugin, Nub 0.10.0 and FFmpeg. Install the system `ffmpeg` package on the API host and test runner. Keep both `ffmpeg` and `ffprobe` on the PATH. The synthetic tests use the libvpx, libopus and libx264 encoders. The [CI setup](.github/workflows/check.yml) shows the Ubuntu installation. Install the pinned Nub release with npm or [mise](https://nubjs.com/docs).

```sh
npm install --global @nubjs/nub@0.10.0
# Or, if you use mise
mise use --global nub@0.10.0
```

Use synthetic Guests, devices and files only. A confirmed Voice or Video Match can start capturing permitted inputs automatically. The [Conversation checks](docs/conversation-acceptance.md) supply test media to two independent browser contexts. Review the [requirements before testing with real participants](docs/product-overview.md#before-testing-with-real-participants).

For a fresh checkout, run these commands from the repository root. Keep any existing local environment files.

```sh
nub node install
nub install --frozen-lockfile
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
nub run db:up
nub run media:up
nub run dev
```

Open [Ollu.tv](http://127.0.0.1:3000/). The root redirects to [English](http://127.0.0.1:3000/en) or [Brazilian Portuguese](http://127.0.0.1:3000/pt-br) using the locale cookie and browser preferences. The home page remembers the selected Country Room and Mode independently of Interface Language.

The [media stack](docs/local-recording.md) starts LiveKit, Egress, the recording template, a separate Redis and a private MinIO bucket. For Text and attachment work alone, `nub run storage:up` starts just MinIO and initializes the bucket. Keep the disposable `S3_*` and `LIVEKIT_*` settings in the [API environment](apps/api/.env.example). The API reaches MinIO on loopback and Egress reaches the same bucket at `http://storage:9000`. Keep signing and storage credentials out of the web app.

For later sessions, `nub run db:up` starts PostgreSQL and Redis and applies pending migrations to the configured `DATABASE_URL`. Use the local URLs from the API example for development. Run `nub run media:up`, then `nub run dev` to start Next.js and NestJS with automatic reload.

The recording template loads its scripts at startup. After changing them, wait for all local calls and recording jobs to finish. Run `docker compose -f compose.media.yaml up -d --no-deps --force-recreate --wait template egress` to reload both services together.

| Service | Local address |
| --- | --- |
| Web | `http://127.0.0.1:3000` |
| API | `http://127.0.0.1:3001` |
| PostgreSQL | `127.0.0.1:54329` |
| Redis | `127.0.0.1:63799` |
| LiveKit signaling | `ws://127.0.0.1:17880` |
| LiveKit media | `127.0.0.1:17882` UDP or `127.0.0.1:17881` TCP |
| Recorder readiness | `http://127.0.0.1:17883` |
| MinIO | `http://127.0.0.1:19000` |

The local Compose network uses `10.245.112.0/28` to avoid relying on Docker's automatic subnet pool. If that subnet overlaps a network on your machine, set `OLLU_DOCKER_SUBNET` to an unused private CIDR in your shell or the repository root `.env` before starting Compose.

The [API configuration](apps/api/src/config/config.module.ts) validates the database and Redis URLs, listener address, proxy settings, and allowed web origin at startup. The web app reads `NEXT_PUBLIC_API_URL` at build time. Set `WEB_ORIGIN` to the exact origin used in the browser. With the default development setup, [localhost](http://localhost:3000/) and [127.0.0.1](http://127.0.0.1:3000/) both work on the configured scheme and port. The web app uses the page's loopback hostname for HTTP and Socket.IO. Stay on one hostname across tabs because each hostname has its own Guest cookie. Production accepts only the configured origin.

### Open the development build on another device

**Android over USB.** Start the local services above, enable USB debugging and authorize the computer on the phone. With `adb` on your path, run `nub run dev:adb` in a second terminal. Open [localhost](http://localhost:3000/) in Chrome on Android. Run the command again after reconnecting the device. Set `ANDROID_SERIAL` to select a device if more than one is connected.

The [ADB script](scripts/dev-adb.sh) maps four TCP ports to the same ports on the computer. The web app and API use 3000 and 3001. Those two ports alone let Guests match and chat, but calls also need 17880 for LiveKit signaling and 17881 for WebRTC over TCP. ADB does not forward UDP. Keep storage, databases and recorder checks private.

**Over the local network.** Use the HTTP launcher below for the interface. For a synthetic call over the network, follow the [phone setup](docs/local-recording.md#connections-and-phones). The phone needs trusted HTTPS for the web app and API, secure WebSockets for signaling and a reachable WebRTC media path.

On Linux with `iproute2` and `socat`, set `LOCAL_LAN_IP` in `apps/api/.env` to the computer's private IPv4 address. Keep the default loopback hosts and ports. Run `nub run dev:lan` from the repository root in place of `nub run dev`. Open the printed URL on a device on the same network. Allow TCP ports 3000 and 3001 only from that network.

The launcher forwards those two ports for the directly connected subnet and sets `NEXT_PUBLIC_LAN_IP` for Next.js. The browser uses the same host for the web app, guest cookie, API and Socket.IO. PostgreSQL and Redis stay on loopback. Stop the launcher with Ctrl+C to stop sharing.

Use a trusted development network. HTTP traffic is unencrypted. With [local estimates](#estimate-origins-locally) enabled, devices use the development computer's public IP estimate. The simulator stays on localhost. Each browser profile and hostname has its own Guest cookie.

## Report a Conversation

For an existing installation, run `nub run db:migrate` from the repository root before starting the updated API. Migrations 0017–0019 add Administrator access, location snapshots and Reports. Migrations 0020 and 0021 add the review log and Ban history. Migration 0022 stores Appeals. Migration 0023 adds automatic Ban evidence and reporter review. Existing Reports begin on hold. Older Conversations have no location snapshot.

Use two browser profiles with [local Origins](#simulate-presence-locally) and start a Text Match. Demo previews and simulated visitors have no reportable Conversation. Choose **Report** in one profile, select the Conversation and a reason, optionally enter a synthetic comment and choose **Submit report**. Dismiss **Report received** to see the homepage. The partner sees an ordinary departure. The pair cannot match again for 24 hours, even in another Mode or Country Room.

To try [recent reporting](docs/product-overview.md#reporting-a-conversation), use the other profile within ten minutes of departure. Choose **Report a recent conversation** from home or during Search. Opening it during Search costs the current queue position. Reporting a past Conversation leaves any current Match intact.

## Administrator access

On the API host, use Bash to create one Account per Administrator. The first Account uses the same command as subsequent ones. The command reads a single password from standard input. Use a unique, randomly generated password and keep it out of shell history.

```bash
cd apps/api
read -rs -p "New password: " password && printf '\n'
printf '%s\n' "$password" | nub src/admin.ts create reviewer@example.org
unset password
```

For multiple API processes, set the same private `ADMIN_JWT_SECRET` in each process. Generate a random value with `openssl rand -hex 32`. A single local API can omit it and generate a temporary key at startup. Restarting that API forces a token refresh. Use HTTPS outside local development.

Open [the local dashboard](http://127.0.0.1:3000/admin) and sign in. The web server checks the five-minute access JWT with the API before rendering the dashboard. Keep the web and API URLs on the same hostname so both host-only HttpOnly cookies reach the web app and API. After access expires, the browser exchanges its single-use refresh cookie for a fresh pair. The session expires after 30 minutes of inactivity or 12 hours from sign-in. **Sign out** revokes only this session. The Guest cookie and age confirmation remain independent.

The dashboard opens **Visitors** at `/admin/visitors`. Signed-out visitors go to `/admin/login`. Sign in to return to the requested page. Use **Refresh** for current data. Keep screenshots, comments and media private.

### Review a visitor

Use the header to choose a starting point. The routes below omit the language prefix.

| Section | Route | Next step |
| --- | --- | --- |
| **Visitors** | `/admin/visitors` | Search by part or all of a Guest ID and filter by Ban status. Open **Advanced filters** for [activity, location, Reports and age confirmation](docs/product-overview.md#visitor-filters). Remove applied filters individually or clear them together. |
| **Reports** | `/admin/reports` | Open `/admin/reports/[id]` to review the reason, comment, time and shared signals. Follow the links to either participant or their Conversation. |
| **Appeals** | `/admin/appeals` | Review the oldest requests first. Select a request to open the banned visitor’s profile. |

At `/admin/visitors/[id]`, check the Ban status, Conversations and Reports sent and received. Open `/admin/conversations/[id]` to review messages and available recordings. Each history request and each separate attachment or recording request creates an access log entry. Reviewing labeled View-once Media leaves the recipient's opening intact.

Choose **Manage bans** at `/admin/visitors/[id]/bans`. Select a future date and time in the displayed time zone or **Forever**, enter a reason and choose **Ban visitor**. A timed Ban expires automatically. To restore access now, choose **Remove ban** for an Early Unban or **Reverse ban** to correct a mistake. Enter a reason for either decision. If another Administrator has acted, refresh and review the latest decision first. Manual Bans have no effect on automatic escalation.

### Review reporter independence

In **Reports**, open a case marked **Review reporter identity**. Compare the reporter with the other reporters for the same visitor. If uncertain, leave the case pending. Otherwise select **Confirm a distinct reporter** or **Exclude from automatic bans** and save. The third eligible reporter within 30 days can trigger an immediate Ban. Open **View visitor bans** to see the level and links to the three Reports.

[Automatic Bans](docs/adr/0003-progressive-bans-with-review.md#automatic-escalation) progress from 24 hours to seven days to indefinite. **Remove ban** preserves the automatic level. **Reverse ban** removes that step. Both leave the previous Reports out of the next round.

### Verify recognition and Appeals locally

1. Open a synthetic Guest session with local storage and FingerprintJS available. Confirm age and note the Guest ID in **Visitors**. Keep the same web origin throughout the check.
2. Ban that visitor. In the Guest browser, remove only the `ollu.guest` cookie, keep the `ollu.browser-key` local storage entry and reload. Choose **Start chatting**. The homepage should show the restriction before Search starts.
3. Choose **Appeal ban**, optionally enter a synthetic note and choose **Send appeal**. Reopen the dialog to check the receipt. In **Appeals**, verify that the request links to the original Guest ID.
4. Lift the Ban and refresh **Appeals**. The request should leave the queue. The Guest can start again with the original age confirmation.
5. Clear all site data in the synthetic Guest browser and reload. The new Guest should need a fresh 18+ confirmation. See the [recovery rules](docs/adr/0004-guest-identity-and-abuse-signals.md#same-browser-recovery).

### Reset or disable an Administrator Account

From `apps/api`, reset an active Account’s password to revoke all its sessions immediately. The Administrator must sign in again with the new password.

```bash
read -rs -p "New password: " password && printf '\n'
printf '%s\n' "$password" | nub src/admin.ts reset-password reviewer@example.org
unset password
```

To withdraw access, run the following command from `apps/api`. It revokes every session for this Account and blocks sign-in. A password reset cannot reactivate the Account. Its email stays reserved. Both operations leave other Accounts and Guest sessions unchanged.

```bash
nub src/admin.ts deactivate reviewer@example.org
```

## Search signals

The browser uses free FingerprintJS when opening a Guest session and at Start and Next with vendor monitoring disabled. Collection has a 1.5-second limit. If it fails, the browser omits recognition data at session opening and sends an unavailable signal at Search start or Next. Keep session bodies and Socket.IO payloads out of logs. The API derives an HMAC using a random key shared by workers in the same Redis namespace. Use a separate `PRESENCE_NAMESPACE` for each installation.

Redis 8 expires each derived identifier or unavailable marker independently 30 days after its last observation. Clearing local Redis also clears the installation key, recognition bindings and Search signals. A valid Guest cookie still resolves through PostgreSQL. Matching Search signals flag cases for review without merging visitor profiles or moving Bans.

## Temporary IP limits

Set positive integers in `apps/api/.env` and use the same settings, Redis server and `PRESENCE_NAMESPACE` on every API instance. Each operation has a separate fixed window per IP starting with the first use. Rejections do not extend it.

| Operation | Maximum | Window in seconds |
| --- | --- | --- |
| New Guest Identities | `GUEST_LIMIT=20` | `GUEST_WINDOW_SECONDS=600` |
| Search starts, including Next | `SEARCH_LIMIT=60` | `SEARCH_WINDOW_SECONDS=60` |
| Failed Administrator sign-ins | `SIGN_IN_LIMIT=10` | `SIGN_IN_WINDOW_SECONDS=900` |

Successful sign-ins neither consume nor reset the allowance. Once the limit is reached, all new sign-ins from that IP must wait for the window to expire.

Redis expires the counters automatically. The API uses the socket address unless a [trusted proxy](#country-room-suggestions) supplies the visitor address. Changing the estimated Origin or Country Room does not reset a counter. HTTP 429 responses include `Retry-After` in seconds. Search replies provide the same wait through `retryAfterSeconds`. Existing sessions, reconnections and Conversations remain available. A rejected Next leaves the Conversation open.

## Guest presence

Open [the English homepage](http://127.0.0.1:3000/en) twice in one browser profile. On an otherwise empty instance, both tabs show **1 online · Only you**. Use a private window for a second Guest. The globe previews [reciprocal country choices](docs/adr/0001-matchmaking-by-country-room.md) without joining a queue or requesting media access.

Use the **Other person’s country** menu or select a highlighted country on the globe. All [249 ISO 3166-1 countries and territories](packages/contracts/src/country-room.ts) are supported. One Guest with a known Origin there makes a country available to everyone, regardless of Mode or target. Your own Origin counts. On a fresh local instance without an IP estimate, the menu stays disabled until a known Origin appears.

To test with [local simulation](#simulate-presence-locally), choose Video in both windows. Set **My location** to Salvador in one window and New York in the other. Select the United States in Salvador and Brazil in New York. Both windows should show **2 online** and an arc to the other city. Switch Salvador's target to Brazil. Both arcs disappear and each window counts only its own Guest.

The browser calls `POST /guest/session` with credentials and connects to Socket.IO over WebSocket. Use same-site web and API hosts. The API sets a host-only, HttpOnly, SameSite=Strict cookie for one year, with Secure enabled for HTTPS web origins. PostgreSQL stores a unique digest on the User.

The API checks access when opening a session, connecting, selecting a group and renewing a lease every five seconds. Concurrent checks share batches of up to 1,000 Guests. An archived User or a Guest with an active Ban loses access and leaves the totals as soon as the restriction is detected. The `banned_until` column accepts a future timestamp for a temporary Ban or PostgreSQL `infinity` for an indefinite Ban.

On connection or reconnection, send `presence:resume` with the saved or suggested [Country Room and Mode](packages/contracts/src/presence.ts). An existing membership takes precedence. For an explicit choice, send `presence:select` with both fields on the same connection. The server acknowledges each valid request with the current selection revision. All tabs for the Guest receive the accepted group and revision in complete `presence:view` snapshots. The `group.countryRoom` field holds the target. The server supplies the viewer's location in `origin`.

The API sends `presence:countries` on connection and whenever the available set changes. This sorted list of alpha-2 codes drives the menu and globe highlights. The `countries` field in `presence:view` describes the viewer's preview separately. When the last Guest in a country leaves and their reconnect grace period expires, the country drops out of the choices. Existing selections remain visible with **0 online** in that country. Changing only the Mode preserves a saved destination even before the first subscription completes. If a country switch races the last departure, the API keeps the current target or uses the initial suggestion for a new Guest.

Treat the revision as a positive integer supplied by the server. Each new membership starts with a fresh revision. An offline edit can include the last known `ifRevision` on resume so it applies to an existing membership only if the selection is still current. Invalid choices produce `presence:error` and leave the prior membership intact.

Redis holds temporary connections and distinct Guest totals under `PRESENCE_NAMESPACE`. API instances serving the same site must share the namespace, `REDIS_URL`, and `DATABASE_URL`. The API batches snapshots every 250 ms. When the last tab disconnects, the identity stays online for 30 seconds to allow reconnection. If an API disappears, its connection leases expire within 12 seconds before that grace period.

### City presence

The globe header counts the viewer once plus everyone in the selected country who chose the viewer's country and the same Mode. A country estimate alone counts, but arcs end only at an active city other than the viewer's. Hover over or tap a point to see its location and count. The viewer's own point represents their entire city and shows **You**. The **Safety** dialog explains how location estimates work.

In the live preview for a known Origin, `countries` includes the viewer and `cities` contains the compatible activity in the target country. When the target is the viewer's own country, that activity already includes the viewer. When the target is abroad, the viewer's city appears in `origin` and stays out of `cities`.

When the viewer's origin is unknown, the globe shows aggregate activity for everyone who chose the same Country Room and Mode. It draws no arc. A Guest with an unknown origin cannot appear as a candidate or make a country available.

The API estimates origin on each connection without asking the browser for location access. The server groups Guests by country, normalized city name and region code when available. Cities with the same name in the same country can be grouped together when the provider omits the region. The public marker uses coordinates rounded to one decimal place and stays fixed while the city has active members.

The live `cities` list includes up to 192 cities, prioritizing those with more Guests and keeping a destination in the selected country when possible. The limit leaves country and online totals unchanged. For the duration of a Match, only the two Guests receive a separate [confirmed route](docs/matchmaking-globe.md) in `presence:view`. Redis holds the rounded markers temporarily, even when a city drops out of the live list.

### Simulate presence locally

Run `nub run dev` and choose **Simulate presence** below the globe on [localhost](http://localhost:3000/en). With the default local setup, the simulator works without an external location provider.

- **My location** changes your marker to a sample city, a country, or an unknown origin. **Automatic by IP** restores the estimate from the current connection. Your room, mode and identity stay the same.
- Choose a sample city or **Country only** for visitors, set the quantity and target country, then choose **Add**. Both your location and visitor locations support all 249 countries and territories with **Country only**. The target defaults to your estimated country when known, otherwise to your selected Country Room. **Spread across cities** adds one person per sample city where several are available. Each simulated visitor keeps their target and the Mode in use when you added them.
- **Online only** is the default. These visitors contribute to the globe and totals. **In queue** also enters them in matchmaking. Each has a distinct temporary identity and can pair only with a testing Guest. The simulator acknowledges its side automatically and the result says **Simulated visitor**. **Next** returns that same visitor to the queue.
- **Remove all** clears every simulated visitor created by this tab across groups. Each tab can create up to 50 temporary visitors. They disappear when the tab reloads or disconnects. If the API worker stops abruptly, their leases expire within 12 seconds of the last renewal. No Account or Guest session is created for them.

To [test the queue](apps/web/test/simulation.acceptance.ts) on an empty instance, use two browser profiles in Text. Set **My location** to Bogotá in each. In the first, add Salvador targeting Colombia with **Online only**. In the second, select Brazil and start. You should see activity while searching. In the first, switch to **In queue** and add Recife. After the match, add Manaus. **Next** in the second profile should find Manaus. Choose **Next** again to see **Waiting for someone new** before Recife returns. **Remove all** in the first profile should put the second profile back in the queue.

The web simulator requires a development build and direct loopback access to both applications. The API requires a local allowed Origin, a Guest connection, and development mode with no trusted proxies. Isolated integration tests can enable the same controls with `NODE_ENV=test` and `LOCAL_TEST_ORIGINS=true`. Production ignores simulation commands.

### Estimate origins locally

A loopback connection alone has no geographic estimate. If **Start chatting** cannot estimate your country in local development, choose **Set test location**, select a sample city under **My location**, close the simulator and try again. This override lasts for the connection. Changing the target country alone leaves your Origin unchanged. For a direct local development session, opt in to [GeoJS](https://www.geojs.io/docs/v1/endpoints/geo/).

```sh
NODE_ENV=development LOCAL_GEOJS=true nub run dev
```

GeoJS sees the development machine's public outbound IP. The API sends no browser cookies or identifiers. It caches the estimate in memory for 60 seconds and gives the lookup two seconds to respond. An estimate may reflect an ISP or VPN. Only a local web origin, a loopback API listener and peer, and empty proxy settings allow this lookup. It is disabled by default and unavailable in production.

Open [the homepage](http://localhost:3000/en) in a regular window and a private window. If GeoJS places both visitors in Brazil, choose Brazil and Video in both. On an otherwise empty instance, each shows **2 online**. If GeoJS resolves the same city for both visitors, each sees one **You** marker and no arc.

For repeatable local tests, run `NODE_ENV=development LOCAL_GEOJS=false LOCAL_TEST_ORIGINS=true nub run dev`. Set a session cookie in each profile's browser console, then reload both pages.

```js
// First profile
document.cookie = "ollu.origin=salvador; Path=/; SameSite=Strict"
// Second profile
document.cookie = "ollu.origin=new-york; Path=/; SameSite=Strict"
```

Choose the United States in the first profile and Brazil in the second, with the same Mode in both. The visitors see each other's markers when both points are in view. The cookie accepts a [sample city key](packages/contracts/src/simulation.ts), `unknown`, or an ISO 3166-1 alpha-2 country code. Clear it with `document.cookie = "ollu.origin=; Path=/; Max-Age=0"` and reload. No city is simulated by default. The fixture requires a loopback listener and peer and an explicit `development` or `test` environment. Guest Identity, Socket.IO and Redis remain active throughout.

### Recover presence across two API instances

After [local setup](#local-development), use a development database and run these commands from the repository root.

```sh
nub run db:up
nub run --filter @ollu/api test:presence
```

The [last-tab test](apps/api/test/presence.test.ts) starts two NestJS listeners on free loopback ports with shared PostgreSQL, Redis and a unique namespace. Socket.IO observers on both instances see three Guests. One Guest reconnects through the other instance after about 27 seconds. The other Guest closes both tabs. Both observers should see the count fall to two only after 30 seconds from the last close, then rise to three on return.

The [recovery tests](apps/api/test/presence-recovery.test.ts) also stop a dedicated API child process abruptly. A Guest connected to both instances and one who reconnects to the survivor stay online. The third Guest and their country contribution disappear after the lost connection lease and grace period. Allow about 45 seconds for this test. A separate case leaves the site completely idle for 31 seconds, then verifies that the returning Guest can start in a different group.

To check the browser [recovery flow](apps/web/test/recovery.presence.ts), follow the [Playwright setup](#verification) and run `nub run test:browser --project=presence recovery.presence.ts` with `PLAYWRIGHT_BASE_URL` unset. Taking a browser offline marks the last count as stale. Choosing another group hides the old count until a fresh snapshot arrives. Entry controls remain available throughout.

For an isolated two-process run with up to 5,000 concurrent Socket.IO connections, see the [presence capacity report and reproduction steps](docs/presence-capacity.md). Each run creates fresh local PostgreSQL and Redis containers.

## Matchmaking

Continue the [two-window example](#guest-presence) with both Guests targeting Brazil. Switch both to Text for a device-free check. Each Guest needs a known Origin. Use [simulation](#simulate-presence-locally) or [enable local estimates](#estimate-origins-locally), then use **Try again** if needed.

1. In Salvador, choose **Start chatting** and confirm 18+ if prompted. The globe expands to **Searching**. The Guest in New York is online, but Salvador is still looking in Brazil.
2. In Salvador's expanded globe, click or tap the highlighted United States. The timer restarts at zero and Text stays selected. The route now leads to New York. The Guest there still needs to join the queue.
3. In New York, choose **Start chatting** and confirm 18+ if prompted. Both windows should reach **Match found**. [Exchange messages](#exchange-messages-after-a-match), then choose **Next** in one window. Both Guests start searching again with their previous choices. If nobody else is available, both see **Waiting for someone new**.

The [age confirmation migration](apps/api/drizzle/0005_guest-age-confirmation.sql) leaves existing Guests unconfirmed. The first successful `POST /guest/confirm-age` with `{"ageConfirmed":true}` saves the declaration in PostgreSQL. Each press of **Start chatting** checks `ageConfirmed` through `POST /guest/session`. Confirmation carries across visits, tabs and Modes for that Guest Identity. **Safety** keeps the history and recording disclosure available.

A valid Guest cookie takes precedence. If the cookie is missing, the API can [restore the same Guest](apps/api/test/guest-recognition.test.ts) using a matching fingerprint and a server-issued browser key in local storage. Redis retains the derived binding for 30 days after its last observation. Recovery replaces the cookie and preserves age confirmation, history and Bans. Clearing all site data removes both credentials. Without a match or with collection blocked, a browser without a cookie receives a new identity. Keep session bodies out of logs.

Once the server confirms age, a connected tab calls `POST /presence/check-tab` with the current cookie and its Socket.IO ID in the `tab` field. A `{"current":false}` reply makes the tab discard the old snapshots and reconnect with the reviewed Country Room and Mode. A disconnected tab authenticates with the current cookie on reconnection.

After `presence:resume`, the same Socket.IO connection carries [matchmaking commands and views](packages/contracts/src/matchmaking.ts). Send `match:command`, observe `match:view` and answer `match:probe` with `true` from the controlling tab. During a Search the second argument to `match:view` gives elapsed milliseconds measured by Redis. The browser advances that timer with `performance.now()` so changing the device clock leaves the 20-second offer unaffected.

Redis coordinates one Search, Reservation or Match per Guest Identity across API instances. A second tab can **Take control** without losing the Guest's place. [Canceling while offline](apps/web/test/match-recovery.acceptance.ts) returns the controlling tab home immediately. When the tab reconnects, it cancels the suspended Search directly, without rejoining the queue.

During **Searching** or **Waiting for someone new**, the connected controlling tab can [switch countries on the globe](docs/adr/0001-matchmaking-by-country-room.md#country-availability) immediately. After 20 seconds, **Change country or mode** also opens a dialog for editing either choice. A new Search resets the timer and queue position. **Keep waiting** preserves both.

| State | What to expect |
| --- | --- |
| Searching | The map shows compatible online activity. A saved target still works at zero. |
| Waiting for someone new | Only recent partners are available. The [queue rules](docs/adr/0001-matchmaking-by-country-room.md#queue-order) allow a repeat after 15 seconds together without a new alternative. |
| Connecting | The target is fixed. The server reserves both Guests for up to five seconds. Both tabs acknowledge automatically. **Cancel**, Escape and browser Back work until confirmation. |
| Match found | The result shows the partner’s estimated country and, when available, city. **Next** starts a fresh search with the same choices. **Leave** returns home. |
| Search paused / Reconnecting | A disconnected Guest has 30 seconds to reclaim a queue position or 15 seconds to recover a confirmed pair. The connected partner can still use **Next** or **Leave**. |
| The other person left | The controlling tab automatically starts a new Search in the same Country Room and Mode. If that fails, choose **Search again** or **Back to homepage**. |

See the [desktop and mobile globe checks](docs/matchmaking-globe.md) and [two-instance queue measurements](docs/matchmaking-capacity.md) for reproduction steps and limitations.

### Conversations

Apply all [migrations](apps/api/drizzle) with `nub run db:up` before starting the API. After both controllers acknowledge a real Reservation, PostgreSQL records one Conversation with both Guest Identities, Mode and server start time. The two `match:view` snapshots share a `conversationId` during the Match and its recovery window. Each Guest has a different `pairId` for commands. Taking control in another tab rotates that Guest’s `pairId` while preserving the Conversation. The [access check](apps/api/src/modules/matchmaking/services/authorize-conversation.service.ts) requires the current controller and both Guests to be eligible.

The logo asks for confirmation before leaving. **Leave**, **Next**, the end of the 15-second recovery window and loss of access each close the Conversation once. A later Match receives a fresh ID. Redis keeps pending updates until PostgreSQL accepts them, so another API worker can finish an interrupted write. Local Redis is ephemeral. Stopping it loses pending updates and Match recovery state.

### Preview the conversation screens

With the web development server running, open [Video](http://127.0.0.1:3000/en/preview/video), [Voice](http://127.0.0.1:3000/en/preview/voice) or [Text](http://127.0.0.1:3000/en/preview/text). Use `/pt-br/` in place of `/en/` for Brazilian Portuguese. These development routes use a sample match from Salvador to Lisbon. **Next** replays the transition. **Leave** returns home. Clicking the logo asks for confirmation before leaving.

In Video and Voice, the bottom chat button opens and closes the panel. It starts closed on phones. In Video, drag the self view and release it to snap to the closest corner. Tap it to cycle through the corners or use the arrow keys.

Development previews and simulated visitors use read-only sample messages and camera stills. They request no devices, upload no files and create no Conversation History.

### Exchange messages after a Match

Use the two independent browser profiles above and choose the same Mode. The controlling tab in each profile can send text and emojis as soon as the Conversation opens. In Voice or Video, use the chat button to open the panel on a phone. On desktop, **Enter** sends and **Shift+Enter** adds a line break. On a phone, **Return** adds a line break and the send button submits. A draft over 2,000 characters remains editable.

A single check means saved in PostgreSQL, two mean delivered and two highlighted checks mean read. **Retry send** reuses the original identifier in the same Conversation. **Next** and **Leave** discard the local draft. To exercise two Guests against the local test services, run `nub run test:browser chat.acceptance.ts`.

Choose **Attach a photo or video** to preview one file and optionally add a caption. Each selection starts with regular sharing. Both participants see regular photos and play regular videos directly in chat.

The player in chat and the View-once viewer share play, pause, seek, mute and fullscreen controls. Leaving fullscreen returns to the same video with its playback position and sound setting intact. For **View once**, the dialog stays open and the same viewing session continues.

**View once** allows one recipient opening and prevents the sender from reopening the file. The API generates a blurred 4 × 4 WebP from the photo or first video frame. Only the recipient gets this preview before opening. Run `nub run db:migrate` to add the nullable preview column. Earlier attachments use a generic background. The original stays private until the recipient requests it. A canceled or failed load before display releases the opening. The browser confirms a displayed frame on that same exclusive opening. Lost responses can be retried without downloading the file again.

After display the viewer asks before closing and disables common save, drag and long-press actions. A browser cannot prevent screen capture or extraction of bytes already delivered to the device. [View-once Media](docs/product-overview.md#chat) stays in private Conversation History.

The composer checks file signatures to handle missing or inaccurate MIME types. The API validates the decoded content.

- **Photos** can be up to 10 MB (10,485,760 bytes) and 64 million decoded pixels. The API accepts JPEG, PNG, WebP, GIF and AVIF. Animated GIF and WebP retain their frames. For other images the browser can render, including SVG, the composer uploads a still PNG or WebP within the same size limit.
- **Videos** can be up to 100 MB (104,857,600 bytes) and two minutes. Compatible H.264 MP4 and VP8 or VP9 WebM files keep their original encoding. The API can convert other supported files, including QuickTime, Matroska, AVI and Ogg video, to H.264 MP4 with AAC when audio is present. Conversion limits each side to 1,280 pixels and the frame rate to 30 fps. For recognized videos without a local preview, the composer offers conversion on send. Support depends on [container detection](apps/api/src/modules/chat/video.ts), installed FFmpeg codecs and the receiving browser.

Allow memory for each upload and private temporary space for the source video and any converted file. Pending object keys are registered before upload. The message transaction claims the key, and a background worker retries cleanup of abandoned uploads.

### Recorded calls

Use the [two-Guest acceptance checks](docs/conversation-acceptance.md) for Voice and Video. Both browsers join LiveKit with receive-only access. The app can request permission and show a local preview during setup. It sends silence or black frames until Egress confirms playback of the corresponding tracks. The call timer shows connected time only. The recording disclosure stays in the entry prompt and **Safety**.

Use the arrows beside the microphone and speaker to check the selected devices, choose another available device or return to **System default**. If the browser suspends microphone startup after restoring a tab, choose **Enable call audio**. If the browser cannot route playback, choose the output in system settings. **Next** keeps these choices and **Leave** resets them. Muting the microphone ends its current capture. Unmuting requests a fresh source. Muting sound affects local playback only. The app requests mono 48 kHz input with echo cancellation enabled and automatic gain, noise suppression and voice isolation disabled. The browser and hardware determine the actual settings.

Recorder failure pauses transmission and the timer. Chat stays available during recorder recovery. After 30 seconds either Guest can choose **Try call again**. A Match interruption shows **Reconnecting** for up to 15 seconds and suspends sends. The draft remains editable. [Recovery and control transfer](docs/product-overview.md#calls-and-recovery) preserve the Conversation and accumulated call time.

Voice saves Ogg/Opus audio. Video saves a side-by-side 1280 × 720 H.264/AAC MP4 without chat. Each transport room has its own private recording portion. When the Conversation ends and all portions settle, the API links one final Video file in `video_recordings`. It reuses a single portion or assembles several with FFmpeg. Allow private temporary disk space for the original portions and final MP4. PostgreSQL retains the original attempts and their status. Late provider and storage results remain pending with backoff.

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
| `hardDelete(id)` | Permanently removes the matching User when no Conversation references it. |

Direct Drizzle queries see all rows and `db.delete()` performs a physical delete. Use repository methods from application services. No HTTP route exposes these User operations.

## Country Room suggestions

The browser requests a suggestion when the visitor has no saved Country Room. The API suggests the estimated country, falling back to Brazil when the Origin is unknown. A manual selection takes precedence over a late response. The fallback alone never adds Brazil to the available countries.

The API resolves the visitor from the connection address by default. Behind reverse proxies, set `TRUSTED_PROXIES` in `apps/api/.env` to the comma-separated IP addresses or CIDRs of the forwarding hops you operate. The public ingress must replace client-supplied forwarding headers and each subsequent trusted hop must preserve the chain. Express walks back from the socket to the first untrusted address in `X-Forwarded-For`. See the [Express proxy setup guide](https://expressjs.com/en/guide/behind-proxies/).

To use Cloudflare visitor headers, set `CLOUDFLARE_TRUSTED_PROXIES` to the addresses or CIDRs of the immediate peers on a dedicated Cloudflare ingress path. Protect that path with a private origin behind a Cloudflare Tunnel or zone- or hostname-specific Authenticated Origin Pulls. Cloudflare address ranges are shared by multiple zones. If another proxy sits between Cloudflare and the API, restrict it to your authenticated Cloudflare ingress and have it control the visitor headers it sends. Enable Cloudflare's Add visitor location headers transform for `CF-IPCountry` and leave Pseudo IPv4 overwrite disabled to preserve IPv6 addresses. See the [Cloudflare HTTP header guide](https://developers.cloudflare.com/fundamentals/reference/http-headers/).

Set `IPINFO_TOKEN` in the API's secret environment to enable IPinfo Lite. When Cloudflare provides no trusted ISO 3166-1 alpha-2 country code, the API can send the resolved public IP to IPinfo over HTTPS with a one-second deadline. When enabling this provider, set `NEXT_PUBLIC_IPINFO_ATTRIBUTION=true` before building the web app to display the credit in the footer. See the [IPinfo Lite setup and attribution guide](https://support.ipinfo.io/hc/en-us/articles/34121895556242-Legacy-Free-API-vs-IPinfo-Lite).

The API returns only the suggested room code for this request. Keep `Cache-Control: private, no-store` on `/country-room/suggestion` through any load balancer, reverse proxy, or CDN.

On Socket.IO connections the same trusted ingress can provide [Cloudflare location headers](https://developers.cloudflare.com/rules/transform/managed-transforms/reference/) including `CF-IPCity`, `CF-IPLatitude`, `CF-IPLongitude` and optionally `CF-Region-Code` alongside a valid `CF-IPCountry`. Only the visitor receives their own two-decimal coordinates. Other visitors see [city aggregates and rounded markers](#city-presence). Missing or invalid city data leaves a country estimate. IPinfo Lite remains country-only and requires the same footer credit for presence. When neither source provides a country, the origin stays unknown even if Brazil is suggested.

## Verification

For an isolated [synthetic Call Recording check](docs/local-recording.md), run `nub run media:up` and `nub run test:media`. The two browsers exercise LiveKit, Egress and private S3-compatible storage independently of matchmaking.

Run `nub run db:up` and `nub run media:up` before verification. The API attachment tests require the private bucket. `nub run check` checks migration metadata, runs ESLint, checks TypeScript, runs the Node tests and builds both apps. Run `nub run test` for just the Node suites.

The [API suite](apps/api/package.json) runs up to four test files at once to limit the number of NestJS connection pools sharing the test database. Each scenario keeps its concurrent Guests, workers and deadlines. The database lifecycle test rolls back its transaction. The Socket.IO tests use isolated Redis namespaces and create synthetic Guests in the configured database. Run `nub run --filter @ollu/api test:presence` for the presence subset.

For the full browser suite, stop any local Next.js dev server for this checkout and unset `PLAYWRIGHT_BASE_URL`. Run one suite at a time against the media stack. Install Chromium once, then run Playwright.

```sh
nub run --filter @ollu/web install:browser
nub run test:browser
```

Playwright starts the API and web app on loopback ports 3411 and 3410. It verifies exact counts before other browsers join, then runs desktop followed by mobile to keep the same reciprocal queues from overlapping. The journeys cover both locales and themes, cross-origin Country Room suggestions and [matchmaking with independent Guests](apps/web/test/match.acceptance.ts).

Use `PLAYWRIGHT_DATABASE_URL` and `PLAYWRIGHT_REDIS_URL` to override the local Compose services for a test run. The [access loss tests](apps/web/test/match-access.acceptance.ts) archive a newly confirmed test Guest. Their [fixture](apps/api/test/revoke-browser-guest.ts) requires an `ollu` database on `127.0.0.1` or `localhost` with no URL query parameters. Set `PLAYWRIGHT_BASE_URL` to check the UI on an already running instance. That mode skips the local presence and acceptance suites. Tests that switch between Brazil and the United States require online Guests in both countries.

With `nub run dev` running, check the two HTTP endpoints directly.

```sh
curl -i http://127.0.0.1:3001/country-room/suggestion
curl -i http://127.0.0.1:3001/health/ready
```

The default suggestion is `{"countryRoom":"BR"}`. Readiness returns HTTP 200 with `{"status":"ready"}` when the database responds and HTTP 503 with `{"status":"unavailable"}` otherwise.

Run `docker compose down` to stop PostgreSQL and Redis. Run `docker compose -f compose.media.yaml down` to stop the media services. Redis presence data is temporary. The database and media volumes persist, including private files under `attachments/` and `recordings/`.
