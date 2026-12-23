import { Playout } from "./playout.ts";

const { Room, RoomEvent } = window.LivekitClient;
const room = new Room();
const params = new URLSearchParams(location.search);
const videos = document.querySelectorAll("video");
const slots: string[] = [];
const players = new Map<string, { progress: Playout; sample?: () => Promise<void> }>();
let report: (() => void) | undefined;

room.on(RoomEvent.TrackSubscribed, async (track, publication, participant) => {
  const sid = publication.trackSid;
  if (track.kind === "audio") {
    const audio = track.attach();
    document.body.append(audio);
    await audio.play();
    if (publication.track !== track) return;
    const progress = new Playout(1);
    // Never use volume to infer readiness. Silent RTP and the initial
    // placeholder carry the same clock as speech.
    const sample = async () => {
      const stats = await track.receiver?.getStats();
      if (audio.paused || audio.ended || audio.muted || audio.error) return;
      stats?.forEach((entry: RTCInboundRtpStreamStats) => {
        if (entry.type === "inbound-rtp" && entry.packetsReceived) {
          if (progress.advance(performance.now(), audio.currentTime, entry.packetsReceived)) report?.();
        }
      });
    };
    players.set(sid, { progress, sample });
    await sample().catch(() => {});
  } else {
    if (!slots.includes(participant.identity)) slots.push(participant.identity);
    const video = videos[slots.indexOf(participant.identity)];
    if (!video) return;
    track.attach(video);
    // Warm up on twelve advancing placeholder frames. Keep checking the
    // compositor after release, including while the camera shows black.
    const progress = new Playout(12);
    players.set(sid, { progress });
    const check: VideoFrameRequestCallback = (_, frame) => {
      if (publication.track !== track || players.get(sid)?.progress !== progress) return;
      if (progress.advance(performance.now(), frame.mediaTime)) report?.();
      video.requestVideoFrameCallback(check);
    };
    video.requestVideoFrameCallback(check);
  }
});
room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
  players.delete(publication.trackSid);
  for (const element of track.detach()) {
    if (element instanceof HTMLAudioElement) element.remove();
  }
});

// The built-in template waits for a published track. Start on a successful
// recorder connection so the server can withhold publishing until ACTIVE.
await room.connect(params.get("url")!, params.get("token")!);
const sid = await room.getSid();
console.log("START_RECORDING");
report = () => {
  const query = new URLSearchParams({ room: sid });
  for (const [sid, { progress }] of players) {
    if (progress.ready(performance.now())) query.append("track", sid);
  }
  void fetch(`/playing?${query}`, { method: "POST" }).catch(finish);
};
const timer = window.setInterval(() => {
  for (const { sample } of players.values()) void sample?.().catch(() => {});
  report?.();
}, 250);

const finish = () => {
  if (!report) return;
  report = undefined;
  window.clearInterval(timer);
  console.log("END_RECORDING");
};
room.on(RoomEvent.Disconnected, finish);
room.on(RoomEvent.Reconnecting, finish);
report();
