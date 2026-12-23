const { Room, RoomEvent } = window.LivekitClient;
const room = new Room();
const params = new URLSearchParams(location.search);
const videos = document.querySelectorAll("video");
const slots: string[] = [];
const playing = new Set<string>();

room.on(RoomEvent.TrackSubscribed, async (track, publication, participant) => {
  if (track.kind === "audio") {
    const audio = track.attach();
    document.body.append(audio);
    await audio.play();
  } else {
    if (!slots.includes(participant.identity)) slots.push(participant.identity);
    const video = videos[slots.indexOf(participant.identity)];
    if (!video) return;
    track.attach(video);
    // A single black frame can reach the compositor before its playout clock
    // has settled. Warm up each new camera while it still carries a placeholder.
    let previous = -1;
    let advancing = 0;
    await new Promise<void>(resolve => {
      const check: VideoFrameRequestCallback = (_, frame) => {
        if (publication.track !== track) return resolve();
        advancing = frame.mediaTime > previous ? advancing + 1 : 0;
        previous = frame.mediaTime;
        if (advancing >= 12) return resolve();
        video.requestVideoFrameCallback(check);
      };
      video.requestVideoFrameCallback(check);
    });
  }
  if (publication.track === track) playing.add(publication.trackSid);
});
room.on(RoomEvent.TrackUnsubscribed, (track, publication) => {
  playing.delete(publication.trackSid);
  for (const element of track.detach()) {
    if (element instanceof HTMLAudioElement) element.remove();
  }
});

// The built-in template waits for a published track. Start on a successful
// recorder connection so the server can withhold publishing until ACTIVE.
await room.connect(params.get("url")!, params.get("token")!);
const sid = await room.getSid();
console.log("START_RECORDING");
const timer = window.setInterval(() => {
  const query = new URLSearchParams({ room: sid });
  for (const track of playing) query.append("track", track);
  void fetch(`/playing?${query}`, { method: "POST" }).catch(finish);
}, 250);

const finish = () => {
  window.clearInterval(timer);
  console.log("END_RECORDING");
};
room.on(RoomEvent.Disconnected, finish);
room.on(RoomEvent.Reconnecting, finish);
