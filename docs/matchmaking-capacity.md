# Local matchmaking capacity

Both profiles met the one-second p95 reservation target with **5,000 connected Guests**. The p95 upper bound was **147 ms distributed** and **154 ms concentrated**. No first-round reservation exceeded one second. Every Guest reached Match found exactly once in that round.

## What the measurements cover

On December 22, 2026, two NestJS processes shared PostgreSQL and Redis on one Linux workstation. Both runs used the API, contracts and capacity harness from `96ca4e2`. The [load generator](../apps/api/test/capacity/matchmaking.ts) opened one Socket.IO WebSocket per Guest, with automatic transport reconnection disabled. Each [client](../apps/api/test/capacity/queue-client.ts) used a fresh HTTP session, confirmed age through `POST /guest/confirm-age`, resumed presence, answered controller probes and acknowledged reservations automatically. Only Origin estimates came from local fixtures. The runs used no browser or simulated visitors.

The generator counted distinct server-issued Guest cookies separately from live sockets and required an independent, controlling search and confirmation for every identity. Both profiles reached **5,000 simultaneous connections for 5,000 confirmed identities**, 2,500 per API.

- In the distributed profile the population covered Brazil and Portugal seeking the United States and Japan, and the reciprocal choices, in Text, Voice and Video. Each of the 12 compatible pools contained 207 to 214 pairs.
- The concentrated profile placed all 2,500 Brazilian Guests seeking the United States and 2,500 US Guests seeking Brazil in Text.
- Sessions opened in batches of up to 120. Six Guests on the first API started within two seconds of one another. More than two seconds later, the remaining Guests on that API started in batches of up to 125. Once all 2,500 reported Searching, the other API admitted six arrivals individually and the rest in waves of up to 125. Each wave covered one reciprocal route and Mode and finished when both sides confirmed. Earlier pairs stayed connected.

## Latency

| Profile | Interval | Samples | p50 | p95 | p99 | Maximum |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Distributed | Start to reservation | 2,500 | 66 ms | 147 ms | 158 ms | 159 ms |
| Distributed | Reservation to confirmation | 5,000 | 100 ms | 115 ms | 164 ms | 166 ms |
| Concentrated | Start to reservation | 2,500 | 95 ms | 154 ms | 263 ms | 264 ms |
| Concentrated | Reservation to confirmation | 5,000 | 99 ms | 108 ms | 197 ms | 209 ms |

The timer starts just before the later Guest sends Start, when an eligible pool is already waiting, and stops at that Guest's first `connecting` event. The public protocol exposes no reservation timestamp. This gives a conservative upper bound that includes command transport, access checks and publication to the tab. Queue time before a reciprocal Guest arrives is excluded. A separate sample on **each tab** runs from `connecting` to `matched`, covering automatic acknowledgments, server confirmation and delivery. Percentiles use nearest rank on a monotonic clock, rounded up to milliseconds. The one-second p95 target applies to reservation.

The [globe measurements](matchmaking-globe.md) cover visual transitions separately. The [presence measurements](presence-capacity.md) cover aggregate changes. Neither enters these percentiles.

## Public outcomes

The two workers served disjoint sets of Origins. The generator validated every match snapshot against the public contract, checked the confirmed country, and reconciled exactly one new waiter per arriving Guest in the reciprocal route and Mode. Each of the first six partners was identifiable by a single arrival and a corresponding departure. For larger waves the public protocol permits checking the two sets of participants, without revealing the individual mapping.

Both profiles required exactly one reservation and one confirmation per identity in the first round, distinct participant tokens, no intervening state change and continued control through confirmation. All 2,500 waiting Guests progressed. For the first six, the last four wins had to follow the arrival order of the contenders who had lost twice. The [follow-up scenarios](../apps/api/test/capacity/queue-scenarios.ts) used these six known pairs while the other 2,494 stayed matched.

With the first contender numbered 1, distributed winners were 5, 4, 1, 2, 3 and 6. Concentrated winners were 1, 4, 2, 3, 5 and 6. Each profile had zero missing confirmations, duplicate reservations, conflicting confirmations, self-matches, country or Mode mismatches and unexpected disconnections.

An early run exposed a fairness problem. Two fresh installations picked the same nine winning positions from nine successive groups of ten near-simultaneous candidates. The API now supplies a fresh random seed for each atomic reservation batch. On rerun, the [cold-start test](../apps/api/test/capacity/startup-draws.ts) saw different sequences across installations. It allows repeated individual winners and checks for replay of the whole sequence. Estimating selection probabilities would require a larger sample.

After a quiet repeat, three former participants competed for two new arrivals. When the twice-passed Guest's recent partner returned, that partner matched a new candidate ahead of the priority repeat. The next reservation deliberately omitted one acknowledgment while both clients continued answering probes. The responsive Guest regained the original search token and arrival time. A late reply was rejected. The runner retried Next, repeated the first acknowledgment, raced cancellation against final acknowledgment and retried the final acknowledgment after resolution.

| Profile | Repeat with no new arrival | Time beyond 15 s | Release after one missing acknowledgment | Race outcome |
| --- | ---: | ---: | ---: | --- |
| Distributed | 15,030 ms | 30 ms | 5,168 ms | Canceled |
| Concentrated | 15,098 ms | 98 ms | 5,108 ms | Canceled |

Both timed checks start when the later Guest sends Start. The repeat ends on Connecting and the failed reservation ends when the responsive Guest sees Searching again. These deliberate waits were separate from the first round. The three retries in each profile produced zero extra searches, reservations or confirmations. Each race produced one accepted command and one stale reply.

## Worker loss

The generator sent SIGKILL to the second API with all 5,000 clients still connected. All times below start at the signal. Detection ends at the last Reconnecting view among the 2,494 surviving tabs in the untouched pairs. After detection, one queued Guest reclaimed the same search token and queue position and matched a fresh partner. In parallel, the 2,494 disconnected partners resumed on the survivor in batches of 100. Recovery ends when both sides of every tracked pair have control again with their original pair tokens and unchanged partner locations.

| Profile | Loss detected | Search resumed | New match confirmed | All 2,494 pairs recovered |
| --- | ---: | ---: | ---: | ---: |
| Distributed | 3,018 ms | 3,064 ms | 3,220 ms | 5,863 ms |
| Concentrated | 2,874 ms | 2,974 ms | 3,155 ms | 5,676 ms |

In each run the worker loss disconnected 2,500 tabs. All 2,495 requested resumes succeeded. Five callers from the earlier scenarios stayed offline by design, leaving **4,995 connections on one API**. Each returning member of the 2,494 tracked pairs then sent Leave. The other side observed exactly 2,494 departures with matching local pair tokens.

## Integration checks

The [workspace and browser checks](../README.md#verification) ran on separate copies of `5a1dd86`, each with its own PostgreSQL and Redis instances. Both runs used the same application and test sources.

`nub run check` passed migration checks, lint, type checking, **130 API tests**, **9 web tests** and both production builds. The API suite covered [fairness](../apps/api/test/fairness.test.ts), [reservations](../apps/api/test/reservation.test.ts), [Next and repeats](../apps/api/test/next.test.ts) and [recovery](../apps/api/test/match-recovery.test.ts), including loss of a worker during a reservation and both sides of the queue and pair recovery deadlines.

`nub run test:browser --workers=2` passed **123 Chromium tests** in 6.5 minutes, with 11 presence checks, 56 desktop checks and 56 mobile checks. The two layouts exercised [saved destinations and Guest replacement](../apps/web/test/guest.acceptance.ts), [offline cancellation](../apps/web/test/match-recovery.acceptance.ts), [access loss](../apps/web/test/match-access.acceptance.ts) and [the confirmed route through a switch to 2D](matchmaking-globe.md). Neither suite skipped any tests.

## Reproduce

The host used Linux 7.3.6 x86-64, AMD Ryzen 7 5700X (8 cores, 16 threads), 15.5 GiB RAM and a soft limit of 524,288 open files. The generator and both APIs ran Node 26.14.0 through Nub 0.10.0 with Socket.IO 4.8.4. PostgreSQL 17.11 and Redis 8.10.3 ran in local Docker containers with Redis persistence disabled.

| Profile | All sessions open | All pairs confirmed | Mean host CPU | Available RAM | Peak RSS, generator / first API / second API |
| --- | ---: | ---: | ---: | ---: | ---: |
| Distributed | 13.90 s | 23.31 s | 13% | 4,119 MiB | 418 / 441 / 459 MiB |
| Concentrated | 13.40 s | 22.53 s | 19% | 4,077 MiB | 396 / 479 / 464 MiB |

Elapsed times start after service setup. CPU usage averages the whole host through first-round confirmation, including unrelated processes. Memory figures come from Linux at that checkpoint.

Use a Linux machine with `/proc`, the pinned Node version, Nub, Docker Engine on `/var/run/docker.sock` and cached `postgres:17-alpine` and `redis:8-alpine` images. Run the following commands one at a time from the repository root. Avoid other load while measuring.

```sh
nub install --frozen-lockfile
free -h
ulimit -n
cd apps/api
nub --no-env-file test/capacity/startup-draws.ts
nub --no-env-file test/capacity/matchmaking.ts distributed 200
nub --no-env-file test/capacity/matchmaking.ts distributed 5000
nub --no-env-file test/capacity/matchmaking.ts concentrated 5000
```

The [fixture](../apps/api/test/capacity/fixture.ts) creates disposable containers on random loopback ports, applies migrations and gives the two APIs a fresh namespace. The runner accepts even populations from 200 to 5,000. It stops the ramp if Linux reports less than 1,536 MiB available and exits unsuccessfully on a failed check or missed reservation target. Normal exit, SIGINT and SIGTERM clean up the temporary services. If the generator itself is killed abruptly, check the printed container IDs and stop survivors with `docker --host unix:///var/run/docker.sock stop <id>`.

These short, paced runs cannot establish production capacity or the latency of 5,000 simultaneous Start commands. The generator, APIs and data stores shared a machine. There was no WAN latency, TLS termination, device rendering, external geolocation or sustained churn.
