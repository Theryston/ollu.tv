import { callReplySchema, type CallState, type CallSync, type ConversationScope } from "@ollu/contracts";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import type { Socket } from "socket.io-client";
import { Camera } from "./camera";
import { Microphone } from "./microphone";

export type CallView = Pick<CallState, "phase" | "elapsedMs"> & {
  resumeSound?: () => void;
  localVideo?: MediaStreamTrack;
  remoteVideo?: MediaStreamTrack;
};

export class CallSession {
  private readonly room = new Room({ reconnectPolicy: { nextRetryDelayInMs: () => null } });
  private readonly microphone = new Microphone();
  private readonly camera?: Camera;
  private remoteCamera?: RemoteTrack;
  private readonly tab;
  private readonly playback = new Map<RemoteTrack, HTMLMediaElement>();
  private attemptId?: string;
  private connected = false;
  private stopped = false;
  private approved = false;
  private poll?: number;
  private expiry?: number;
  private view: CallView = { phase: "preparing", elapsedMs: 0 };

  constructor(
    private readonly socket: Socket,
    private readonly scope: ConversationScope,
    private readonly render: (view: CallView) => void,
    video: boolean,
  ) {
    this.tab = socket.id;
    if (video) this.camera = new Camera(localVideo => this.update({ localVideo }));
  }

  start() {
    this.socket.on("disconnect", this.interrupt);
    this.room.on(RoomEvent.Disconnected, this.interrupt)
      .on(RoomEvent.Reconnecting, this.interrupt)
      .on(RoomEvent.SignalReconnecting, this.interrupt)
      .on(RoomEvent.ParticipantPermissionsChanged, (prior, participant) => {
        if (participant === this.room.localParticipant && prior?.canPublish && !participant.permissions?.canPublish) {
          this.interrupt();
        }
      })
      .on(RoomEvent.TrackSubscribed, this.subscribe)
      .on(RoomEvent.TrackUnsubscribed, this.detach);
    void this.microphone.request();
    void this.camera?.request();
    void this.sync();
  }

  private subscribe = (track: RemoteTrack) => {
    if (this.camera && !this.stopped && track.source === Track.Source.Camera) this.remoteCamera = track;
    if (this.stopped || track.kind !== Track.Kind.Audio) return;
    const element = track.attach();
    this.playback.set(track, element);
    document.body.append(element);
    void element.play().catch(() => this.update({ resumeSound: this.resumeSound }));
  };

  private resumeSound = () => {
    void this.room.startAudio().then(() => this.update({ resumeSound: undefined })).catch(() => {});
  };

  private detach = (track: RemoteTrack) => {
    if (track === this.remoteCamera) {
      this.remoteCamera = undefined;
      this.update({ remoteVideo: undefined });
      return;
    }
    const element = this.playback.get(track);
    if (!element) return;
    element.pause();
    track.detach(element);
    element.remove();
    this.playback.delete(track);
  };

  private update(change: Partial<CallView>) {
    if (this.stopped) return;
    this.view = { ...this.view, ...change };
    this.render(this.view);
  }

  private async connect({ token, url }: NonNullable<CallState["connection"]>) {
    await this.room.connect(url, token);
    if (this.stopped) return this.room.disconnect();
    this.connected = true;
  }

  private async sync() {
    if (this.stopped || !this.socket.connected || this.socket.id !== this.tab) return this.interrupt();
    const command: CallSync = { ...this.scope };
    if (this.attemptId) {
      command.participant = {
        attemptId: this.attemptId, connected: this.connected,
        prepared: this.microphone.prepared && (this.camera?.prepared ?? true),
        microphone: this.microphone.sid,
        camera: this.camera?.sid,
      };
    }
    const sentAt = performance.now();
    try {
      const reply = callReplySchema.parse(await this.socket.timeout(this.approved ? 2_000 : 6_000).emitWithAck("call:sync", command));
      if (this.stopped) return;
      if (!reply.ok || this.socket.id !== this.tab || (this.attemptId && reply.attemptId !== this.attemptId) ||
        reply.phase === "interrupted" || (this.approved && !reply.publish)) return this.interrupt();
      if (reply.connection && !this.attemptId) {
        this.attemptId = reply.attemptId;
        void this.connect(reply.connection).catch(this.interrupt);
      }
      if (reply.publish) {
        const remaining = reply.validForMs - (performance.now() - sentAt);
        if (!this.connected) return this.interrupt();
        // An expired setup response must never replace the silent sender.
        if (reply.phase === "recording") {
          if (remaining <= 0) return this.interrupt();
          this.approved = true;
          window.clearTimeout(this.expiry);
          this.expiry = window.setTimeout(this.interrupt, remaining);
        }
        if (remaining > 0) {
          const released = this.approved ? reply.released : [];
          void this.microphone.publish(this.room.localParticipant, released).catch(this.interrupt);
          void this.camera?.publish(this.room.localParticipant, released).catch(this.interrupt);
        }
      }
      const camera = this.remoteCamera;
      this.update({
        phase: reply.phase, elapsedMs: reply.elapsedMs,
        remoteVideo: camera?.sid && !camera.isMuted && reply.released.includes(camera.sid)
          ? camera.mediaStreamTrack : undefined,
      });
      this.poll = window.setTimeout(() => void this.sync(), 250);
    } catch {
      this.interrupt();
    }
  }

  private interrupt = () => {
    this.update({ phase: "interrupted", resumeSound: undefined, localVideo: undefined, remoteVideo: undefined });
    this.stop();
  };

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    window.clearTimeout(this.poll);
    window.clearTimeout(this.expiry);
    this.socket.off("disconnect", this.interrupt);
    this.microphone.stop();
    this.camera?.stop();
    for (const track of this.playback.keys()) this.detach(track);
    void this.room.disconnect();
  }
}
