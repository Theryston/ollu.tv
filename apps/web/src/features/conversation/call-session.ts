import { callReplySchema, type CameraState, type CallState, type CallSync, type ConversationScope, type MicrophoneState } from "@ollu/contracts";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import type { Socket } from "socket.io-client";
import { isDisabled, setDisabled } from "./call-preferences";
import { Camera } from "./camera";
import { Microphone } from "./microphone";

export type CallView = Pick<CallState, "phase" | "elapsedMs" | "remoteMicrophoneState" | "remoteCameraState"> & {
  microphoneState?: MicrophoneState;
  cameraState?: CameraState;
  toggleCamera?: () => void;
  switchCamera?: () => void;
  alternativeCamera?: "user" | "environment";
  toggleMicrophone?: () => void;
  toggleSound?: () => void;
  soundMuted?: boolean;
  remoteAudio?: MediaStreamTrack;
  resumeSound?: () => void;
  retry?: () => void;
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
  private soundMuted = isDisabled("sound");
  private attemptId?: string;
  private retryAttemptId?: string;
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
    private readonly restart: () => void,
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
    void this.sync();
  }

  private requestDevices() {
    void this.microphone.request();
    this.update({
      microphoneState: this.microphone.state, toggleMicrophone: this.toggleMicrophone,
      toggleCamera: this.camera && this.toggleCamera, switchCamera: this.camera && this.switchCamera,
      soundMuted: this.soundMuted, toggleSound: this.toggleSound,
    });
    void this.camera?.request();
  }

  private toggleCamera = () => {
    this.camera?.toggle();
    this.update({ cameraState: this.camera?.state, alternativeCamera: this.camera?.alternative });
  };

  private switchCamera = () => {
    this.camera?.switchCamera();
    this.update({ cameraState: this.camera?.state, alternativeCamera: this.camera?.alternative });
  };

  private toggleMicrophone = () => {
    this.microphone.toggle();
    this.update({ microphoneState: this.microphone.state });
  };

  private subscribe = (track: RemoteTrack) => {
    if (this.camera && !this.stopped && track.source === Track.Source.Camera) this.remoteCamera = track;
    if (this.stopped || track.kind !== Track.Kind.Audio) return;
    // Own playback locally. The SDK unmutes its attached elements when
    // a background page returns, independently of the Guest's choice.
    const element = new Audio();
    element.muted = this.soundMuted;
    element.srcObject = new MediaStream([track.mediaStreamTrack]);
    this.playback.set(track, element);
    document.body.append(element);
    this.update({ remoteAudio: track.mediaStreamTrack });
    if (!this.soundMuted) this.resumeSound();
  };

  private resumeSound = () => {
    if (this.stopped || this.soundMuted) return;
    this.update({ resumeSound: undefined });
    for (const [track, element] of this.playback) {
      void element.play().catch(() => {
        if (this.playback.has(track) && !this.soundMuted) this.update({ resumeSound: this.resumeSound });
      });
    }
  };

  private toggleSound = () => {
    if (this.stopped) return;
    this.soundMuted = !this.soundMuted;
    setDisabled("sound", this.soundMuted);
    for (const element of this.playback.values()) element.muted = this.soundMuted;
    this.update({ soundMuted: this.soundMuted, resumeSound: undefined });
    if (!this.soundMuted) this.resumeSound();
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
    element.srcObject = null;
    element.remove();
    this.playback.delete(track);
    if (this.view.remoteAudio === track.mediaStreamTrack) this.update({ remoteAudio: undefined, resumeSound: undefined });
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
    const command: CallSync = { ...this.scope, retryAttemptId: this.retryAttemptId };
    if (this.attemptId) {
      command.participant = {
        attemptId: this.attemptId, connected: this.connected,
        prepared: this.microphone.prepared && (this.camera?.prepared ?? true),
        microphone: this.microphone.sid, microphoneState: this.microphone.state,
        camera: this.camera?.sid, cameraState: this.camera?.state,
      };
    }
    const sentAt = performance.now();
    try {
      const reply = callReplySchema.parse(await this.socket.timeout(this.approved ? 2_000 : 6_000).emitWithAck("call:sync", command));
      if (this.stopped) return;
      if (!reply.ok && reply.reason !== "unavailable") return this.pause();
      if (!reply.ok || this.socket.id !== this.tab || (this.attemptId && reply.attemptId !== this.attemptId) ||
        (this.approved && !reply.publish)) return this.interrupt();
      if (!reply.retryAllowed || reply.attemptId !== this.retryAttemptId) this.retryAttemptId = undefined;
      if (reply.connection && !this.attemptId) {
        this.attemptId = reply.attemptId;
        this.view = { phase: reply.phase, elapsedMs: reply.elapsedMs };
        this.requestDevices();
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
        retry: reply.retryAllowed && !this.retryAttemptId ? () => {
          if (this.stopped || this.attemptId) return;
          this.retryAttemptId = reply.attemptId;
          this.update({ retry: undefined });
        } : undefined,
        microphoneState: this.attemptId ? this.microphone.state : undefined, remoteMicrophoneState: reply.remoteMicrophoneState,
        cameraState: this.attemptId ? this.camera?.state : undefined, remoteCameraState: reply.remoteCameraState,
        alternativeCamera: this.camera?.alternative,
        remoteVideo: reply.remoteCameraState === "live" && camera?.sid && !camera.isMuted && reply.released.includes(camera.sid)
          ? camera.mediaStreamTrack : undefined,
      });
      this.poll = window.setTimeout(() => void this.sync(), reply.retryAllowed ? 750 : 250);
    } catch {
      this.interrupt();
    }
  }

  private pause() {
    this.render({ phase: "interrupted", elapsedMs: this.view.elapsedMs });
    this.stop();
  }

  private interrupt = () => {
    if (this.stopped) return;
    this.pause();
    this.restart();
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
