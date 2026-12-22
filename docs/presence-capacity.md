# Local presence capacity

## Reciprocal country choices

On December 22, 2026, the distributed profile reached **5,000 connections across 4,750 Guests** in 13.84 seconds. Each API handled 2,500 connections. At every checkpoint, the runner verified the [reciprocal country rule](adr/0001-matchmaking-by-country-room.md) for each visitor with a known origin and checked the selected group's totals for observers with unknown origins. The surviving API recovered in 38.27 seconds after the other process stopped.

All 5,840 changes reached the group observers within three seconds. The p95 was 266 ms for arrivals, 246 ms for switches and 259 ms for departures after the grace period. These timings measure aggregate updates to observers. The checks for individual reciprocal views ran at checkpoints.

## Earlier city presence results

On December 22, 2026, the concentrated profile reached **5,000 connections across 4,750 Guests** in Brazil Text in 13.13 seconds. Each API handled 2,500 connections. The checks covered 948 Guests in Salvador, 948 in New York, two country-only origins and unknown origins. All 5,850 changes converged within three seconds. The runner checked group, country and city totals through room changes, reconnections, expiration and the loss of one API.

| Effective changes | Samples | p50 | p95 | p99 | Maximum |
| --- | ---: | ---: | ---: | ---: | ---: |
| Arrivals | 4,738 | 109 ms | 268 ms | 278 ms | 281 ms |
| Observer moves | 10 | 176 ms | 176 ms | 176 ms | 176 ms |
| Switches | 1,002 | 167 ms | 216 ms | 218 ms | 225 ms |
| Departures after grace | 100 | 261 ms | 263 ms | 263 ms | 263 ms |

The run processed 150,730 views over 97.69 seconds. Recovery after losing one API took 38.71 seconds including lease and grace periods, leaving 2,548 distinct Guests. On the workstation described below, memory available at peak was 5,836 MiB. The generator and two API processes had resident memory high-water marks of 449 / 299 / 299 MiB at that point. Host CPU usage averaged 13% during the ramp. This workload exercised two city markers. It does not establish performance with hundreds of distinct cities.

## Earlier country-only results

Both profiles reached **5,000 concurrent connections across 4,750 Guest Identities**, with 2,500 connections on each API. Each run took about 12.61 seconds to reach the peak and held the full population for 12 seconds before exercising changes.

All 5,840 distributed and 5,850 concentrated changes met the three-second target. The runs took 97.68 and 97.66 seconds respectively, excluding environment setup and cleanup. No unexpected disconnects, protocol errors or count mismatches occurred across 132,961 and 151,757 views.

| Profile | Effective changes | Samples | p50 | p95 | p99 | Maximum | Within 3 s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Distributed | Arrivals | 4,738 | 118 ms | 262 ms | 282 ms | 294 ms | 100% |
| Distributed | Switches | 1,002 | 153 ms | 165 ms | 167 ms | 353 ms | 100% |
| Distributed | Departures after grace | 100 | 252 ms | 253 ms | 253 ms | 253 ms | 100% |
| Concentrated | Arrivals | 4,738 | 98 ms | 266 ms | 273 ms | 277 ms | 100% |
| Concentrated | Observer moves | 10 | 184 ms | 184 ms | 184 ms | 184 ms | 100% |
| Concentrated | Switches | 1,002 | 164 ms | 217 ms | 218 ms | 333 ms | 100% |
| Concentrated | Departures after grace | 100 | 251 ms | 253 ms | 253 ms | 253 ms | 100% |

The 12 observer subscriptions establish the baseline. The 250 extra tabs and the reconnects preserve existing memberships, so they do not add arrival samples. A switch requires convergence at both source and destination. For comparison, the p95 round trip to acknowledge an arrival or selection was 51 ms distributed and 43 ms concentrated.

### Count checks

Group counts below use the order Brazil Text, Voice, Video, then United States Text, Voice, Video. Each row includes the observers.

| Checkpoint | Distributed | Concentrated |
| --- | --- | --- |
| Peak and after 12 seconds | 792 / 792 / 792 / 792 / 791 / 791 | 4,750 / 0 / 0 / 0 / 0 / 0 |
| After 500 moves | 292 / 892 / 892 / 892 / 891 / 891 | 4,240 / 102 / 102 / 102 / 102 / 102 |
| After return and again after reconnects | 792 / 792 / 792 / 792 / 791 / 791 | 4,740 / 2 / 2 / 2 / 2 / 2 |
| After 100 clean expiries | 776 / 776 / 775 / 775 / 774 / 774 | 4,640 / 2 / 2 / 2 / 2 / 2 |
| After process loss and recovery | 426 / 426 / 424 / 424 / 424 / 424 | 2,543 / 1 / 1 / 1 / 1 / 1 |

At peak, both profiles counted 948 Guests each from Brazil, the United States and Portugal, 947 from Japan and 959 of unknown origin. The five empty groups at concentrated peak are inferred from the complete population in Brazil Text. After the ten observers moved, every group had independent coverage on both APIs.

After an abrupt API stop, full recovery took **39.476 seconds distributed and 39.228 seconds concentrated**, including lease and grace periods. In each run 100 Guests resumed, 250 retained a second tab and 2,096 load Guests plus six observers expired. The survivor had exactly 2,548 identities, with 508 from Brazil, 509 each from the United States and Portugal, 508 from Japan and 514 unknown.

## Measurement conditions

Measured on December 22, 2026, on one Linux 7.3.6 x86-64 workstation with a Ryzen 7 5700X (8 cores, 16 threads), 15.5 GiB RAM and a soft limit of 524,288 file descriptors. The runner and both APIs used Node 26.14.0, Nub 0.10.0 and Socket.IO 4.8.4. PostgreSQL 17.11 and Redis 8.10.3 ran in local Docker containers. Redis persistence was disabled. The runner used real timers and loopback networking.

At the first full-population checkpoint, Linux reported 6,243 MiB available for the distributed run and 6,486 MiB for the concentrated run. Resident memory high-water marks for the generator and the two APIs were 386 / 304 / 308 MiB and 380 / 296 / 296 MiB respectively. Average whole-host CPU usage during the ramps was 11% and 12%, including unrelated processes.

Both APIs checked Guest access on each valid selection or resume and at five-second lease renewals. Concurrent access checks shared PostgreSQL reads of up to 1,000 distinct Guests per query. All synthetic Guests remained eligible for the duration.

These short runs measure convergence for the specified synthetic workload. They do not establish a production capacity limit. Clients, servers and data stores shared one machine. The workload omitted WAN latency, TLS termination, browser rendering, third-party geolocation and long-running churn. Waiting for convergence between batches limits the arrival rate.

## Reproduce the measurement

Use Linux with `/proc`, Nub 0.10.0, the [pinned Node version](../.nvmrc) and Docker Engine at `/var/run/docker.sock`. Install dependencies with `nub install --frozen-lockfile` at the repository root. Have the `postgres:17-alpine` and `redis:8-alpine` images cached locally. Check available memory and descriptor limits first. Avoid running builds or browser suites during a measurement.

```sh
free -h
ulimit -n
cd apps/api
nub test/capacity/run.ts distributed 200
nub test/capacity/run.ts distributed 5000
nub test/capacity/run.ts concentrated 5000
```

The [runner](../apps/api/test/capacity/run.ts) takes a profile and a multiple of 20 from 200 to 5,000. Start small. Each ramp stops before the next batch if Linux reports less than 1,536 MiB available. The [fixture](../apps/api/test/capacity/fixture.ts) creates two disposable containers, applies the repository migrations and starts two NestJS processes on random loopback ports. Both share the new PostgreSQL database, Redis instance and a unique presence namespace. Only local test origins are enabled. The command takes no URL, reuses no development service and needs no production credentials.

Exit, Ctrl+C and SIGTERM stop the created processes and containers. Docker removes the containers and their anonymous data volumes. If the runner itself is killed abruptly, check the two container IDs printed at startup. Stop any survivors with `docker --host unix:///var/run/docker.sock stop <id>`. The API children exit when their parent disconnects.

## Workload and timing

- One Node process creates synthetic Guests with `POST /guest/session`. It opens Socket.IO WebSockets using the issued cookies and sends `presence:resume`. The first 250 load Guests at full scale have one tab per API. Twelve additional Guests serve as observers. The other 4,488 Guests have one tab each.
- The distributed profile uses both APIs for all six groups, with two observers per group. The concentrated profile starts everyone in Brazil Text, then moves ten observers to cover the other five groups. Load origins cycle through Salvador, New York, Portugal, Japan and unknown. All observers have unknown origin. Every received view must pass the strict shared schema and report the expected private origin. Unknown origins contribute only to the observers' online totals.
- After each batch of up to 125 new Guests the runner waits for the observers to agree with a separate count of the synthetic population. After reaching the target it waits another 12 seconds. A two-tab Guest switches to United States Video and back while the other four groups stay quiet. Then 500 Guests move from Brazil Text to the five other groups and back.
- One hundred single-tab Guests disconnect and reconnect through the opposite API after two seconds with stale saved choices. Another 100 disconnect permanently. After those memberships expire the runner kills one API without shutdown hooks. One hundred affected Guests resume on the survivor. The remaining abandoned memberships expire. At each checkpoint every connected socket must show the expected group, revision, online count and exact city and country totals.

Each sample ends when the last observer in the affected groups receives the complete aggregate for a batch. Changes within a batch move counts in one direction. A single view can confirm many changes. Using the final aggregate also charges early changes for the rest of the batch.

The client checks that each initial revision is a positive integer, that an ordinary resume preserves it and that each explicit choice advances it. The protocol does not specify a timestamp for each accepted change. The client starts a monotonic clock immediately before each resume or selection emit. This gives an upper bound on time from server acceptance, including transport and queueing before acceptance. A view arriving before the acknowledgement still counts.

For clean departures the start is the local disconnect time plus 30 seconds. That includes the delay before the server registers the close. Process loss is reported separately from the kill signal, including any remaining lease time (up to 12 seconds), grace, broadcast and checks. The runner observes no internal Redis state.

The target is at least 95% of changes within three seconds. Percentiles use nearest rank, rounded up to milliseconds. Each phase must meet the threshold separately. A missing acknowledgement, failed connection, incorrect settled view or missed threshold fails the run.
