# Check the local recording path

For the full in-app flow, including trusted HTTPS on emulated phones, see [Conversation acceptance](conversation-acceptance.md).

The [media proof](../packages/media-test/test.ts) starts two independent Chromium contexts in a fresh LiveKit room. It uses Web Audio and canvas sources, without access to a microphone or camera. It runs outside Guest matchmaking, the web app and the development previews. Use synthetic data only. The [requirements before testing with real participants](product-overview.md#before-testing-with-real-participants) still apply.

## Run the checks

Use Linux with Docker Compose, Nub 0.10.0, FFmpeg and FFprobe on PATH. Allow at least 4 CPU cores and 4 GB for [Egress](https://docs.livekit.io/transport/self-hosting/egress/), plus memory for the browsers and the rest of the stack. Run the following commands from the repository root.

```sh
nub node install
nub install --frozen-lockfile
nub run --filter @ollu/web install:browser
nub run media:up
nub run test:media
```

[Compose](../compose.media.yaml) starts project `ollu-media` with its own Redis and private MinIO volume. It leaves the application database and Redis alone. If the default subnet conflicts, set `OLLU_MEDIA_SUBNET` to a free private /28. Re-run `nub run media:up` to check health and initialize the bucket. After editing the recording template, recreate both services sharing its network namespace.

```sh
docker compose -f compose.media.yaml up --detach --wait --force-recreate --no-deps template egress
```

The test verifies anonymous HTTP 403 on both the bucket and the exact output objects. It downloads each object through authenticated S3 and checks its contents. Inspect the most recent synthetic files at `packages/media-test/test-results/Voice.ogg` and `packages/media-test/test-results/Video.mp4`. They are ignored by Git. Use `docker compose -f compose.media.yaml down` to stop the isolated services. The named volume retains recordings under `proof/`. Deleting that volume would also erase other local media in the same bucket.

## What the recorder proves

1. Create each room explicitly with a unique name and a two-person limit. A retired room cannot be recreated with a participant token. Issue short-lived, receive-only tokens and verify both publication attempts fail.
2. Start RoomComposite Egress with `layout: "grid"` for **both** modes and `audioOnly: true` for Voice. The non-empty layout selects the web pipeline in Voice. The private [template](../packages/media-test/template/room.ts) signals [START_RECORDING](https://docs.livekit.io/transport/media/ingress-egress/egress/custom-template/) after joining. The built-in layout waits for publication and would block this sequence.
3. Wait for the exact job to reach `EGRESS_ACTIVE` before granting microphone publication and, in Video, camera publication. Publishing silence and black frames first gives the recorder time to subscribe. A constant source at zero drives the silent Web Audio track. A disconnected destination can advance the receiver's player clock without sending packets. In an early experiment, publishing directly after `ACTIVE` lost both 400 ms opening video markers.
4. The template reports playback only after audio starts playing or 12 consecutive frames of a camera placeholder reach the compositor with advancing media timestamps. Each video player must continue presenting advancing frames. Each audio player must advance its clock and receive new RTP packets, including during intentional silence. A source drops from the heartbeat after one second without progress, even if the room stays connected. The API can check `HEAD http://127.0.0.1:17883/ready?room=RM_...&track=TR_...&track=TR_...`. Use the room SID and repeat `track` for each published track SID. A 204 confirms all requested tracks. A room-only query checks the recorder heartbeat, which expires after 1.5 seconds. Treat 503, any error or missing status as unavailable. Only Egress can reach the heartbeat writer inside the shared container namespace.
5. Recheck the Egress job. Replace the silent audio on the same sender. Draw camera frames into the existing black canvas so its capture clock and track SID remain stable. A fresh publication needs its own playback confirmation. The two receivers identify the other browser by tone and camera color.
6. Stop the Egress job during transmission. An independent observer detects loss of `ACTIVE`, revokes both permissions and verifies remote tracks disappear. Wait for heartbeat expiry and `EGRESS_COMPLETE` before checking the single private output. A completed partial file after interruption is evidence of the recorded portion only.

The application keeps the Conversation ID across transport rooms. Each new controller binding uses a fresh physical room after the previous one closes. The API waits for the Conversation to end and for every Egress result, including late uploads. It backs off to 30 seconds between checks. A lease lets one worker assemble the final Video recording. A single available portion keeps its key. For multiple portions the worker streams private objects to a temporary directory, copies their H.264 video in order and rebuilds the AAC timeline. It checks duration and format, uploads to a stable private key, verifies the stored length and removes temporary files. An interrupted or failed attempt makes the combined result incomplete. If every attempt failed, there is no final key. Original portions remain linked to the Conversation.

## Verification notes

On a Linux host with 16 logical CPUs, 15.5 GiB RAM, Chromium 161 and FFmpeg 9.1, a sequential run after restarting Egress took 8.59 s to activate Voice and 3.79 s for Video. Under other concurrent local work, one cold start took about 20 s. Measure from the Egress request to confirmed track readiness when budgeting startup.

For a simultaneous run, use two terminals in `packages/media-test` with `node --test --test-name-pattern Voice test.ts` and `node --test --test-name-pattern Video test.ts`. Observe `docker stats ollu-media-egress-1 ollu-media-livekit-1 ollu-media-storage-1` and `docker compose -f compose.media.yaml logs egress` from the repository root.

| Concurrent observation | Voice | Video |
| --- | --- | --- |
| Egress active | 2.67 s | 3.90 s |
| All tracks ready | 3.21 s | 5.06 s |
| Stop request to both browsers losing publication | 114 ms | 114 ms |
| Egress average CPU per job | 0.30 cores | 0.51 cores |
| File | Ogg, Opus 48 kHz | One MP4, H.264 1280 × 720 at 30 fps, AAC 44.1 kHz |

The highest sampled Egress container memory during overlap was 882 MiB. LiveKit used about 98 MiB and storage 78 MiB. These are short synthetic runs with solid colors and tones. They do not predict sustained capacity, bandwidth for natural scenes or speech quality.

Both files retained the 1,200 and 1,600 Hz opening markers followed by the two sustained 440 and 880 Hz tones. Video retained 10 yellow and 9 cyan opening frames, then 71 frames showing red and blue side by side. The template contains no chat. [Inspection](../packages/media-test/inspect.ts) uses 20 ms audio windows and the first colored frame in each half. Marker coverage verifies onset at this resolution. Lossy codecs, WebRTC buffering and frame pacing preclude a claim of sample-for-sample fidelity. The stop test exercises an explicit interruption. A crashed or frozen worker may take longer to detect. Storage completion still needs separate verification after recording stops.

## Storage and credentials

The [local test](../packages/media-test/test.ts) uses only the disposable Compose credentials. It deliberately ignores cloud configuration. The host S3 endpoint is `http://127.0.0.1:19000`. Inside Egress use `http://storage:9000`. The local bucket is `ollu-local` with region `us-east-1` and path-style requests.

For a separate Amazon S3 instance, map server-side environment variables to the [S3Upload destination](https://docs.livekit.io/transport/media/ingress-egress/egress/outputs/) when starting Egress. Use the same destination for authenticated verification.

| Server variable | Amazon S3 value |
| --- | --- |
| `S3_BUCKET`, `S3_REGION` | Private bucket name and actual AWS region |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Restricted server credentials for the required object prefixes |
| `S3_ENDPOINT`, `S3_EGRESS_ENDPOINT` | Set both explicitly to the bucket’s regional HTTPS endpoint, for example `https://s3.us-east-1.amazonaws.com` for `us-east-1`. Omitting either keeps its [local MinIO default](../apps/api/src/config/config.module.ts). |
| `S3_FORCE_PATH_STYLE` | `false` |

Keep [S3 Block Public Access](https://docs.aws.amazon.com/AmazonS3/latest/userguide/access-control-block-public-access.html) enabled. Keep LiveKit signing credentials, S3 credentials and recorder checks on trusted servers. Send browsers only the signaling address and a participant token. Never use public build variables for secrets or reuse the local keys outside this fixture. No AWS resources are provisioned by these checks.

## Connections and phones

All published ports bind to loopback. LiveKit signaling uses TCP 17880, ICE uses UDP 17882 with TCP 17881 as fallback, and only the API needs TCP 17883 for readiness. The recording template, media Redis and Egress need no inbound LAN access.

On Android over USB, [run `nub run dev:adb`](../README.md#open-the-development-build-on-another-device) to forward the app, API, LiveKit signaling and ICE TCP ports. Use the default loopback addresses. This path does not exercise UDP or LAN connectivity.

For a separate synthetic phone check over a trusted private network, follow these steps.

1. Use a private DNS name and a certificate trusted by the phone for web, API and signaling. Terminate TLS with an HTTPS reverse proxy, including WebSocket upgrades for Socket.IO and LiveKit. Use a matching HTTPS `WEB_ORIGIN` and `NEXT_PUBLIC_API_URL` and return a `wss://` signaling URL. Verify `window.isSecureContext` on the phone. The ordinary HTTP LAN launcher alone cannot supply the [secure context](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) required for device APIs.
2. In that test setup only, advertise the host's reachable private address as LiveKit's RTC node IP, preserve connectivity from the recorder, and forward the ICE ports above only from the test subnet. HTTPS proxies carry signaling, while WebRTC needs a reachable media path. See [LiveKit deployment](https://docs.livekit.io/transport/self-hosting/deployment/) and [firewall requirements](https://docs.livekit.io/transport/self-hosting/ports-firewall/) for TURN on restricted networks.
3. Keep MinIO, Redis, Egress and the readiness endpoint private. Use test media and verify both directions, the opening markers and the uploaded files. The loopback proof does not test physical phones or a trusted LAN certificate.
