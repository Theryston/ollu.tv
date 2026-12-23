import { readCallReply } from "./call-reply";
import type { CameraState, CallState, CallSync, ConversationScope, MicrophoneState } from "@ollu/contracts";
import { Room, RoomEvent, Track, type RemoteTrack } from "livekit-client";
import type { Socket } from "socket.io-client";
import { Camera } from "./camera";
import { Microphone } from "./microphone";
import { Speaker, type AudioDeviceChoice, type SpeakerView } from "./speaker";

export type CallView = Pick<CallState, "phase" | "remoteMicrophoneState" | "remoteCameraState"> & Partial<SpeakerView> & {
  elapsedMs?: number;
  microphoneState?: MicrophoneState;
  cameraState?: CameraState;
  toggleCamera?: () => void;
  switchCamera?: () => void;
  alternativeCamera?: "user" | "environment";
  toggleMicrophone?: () => void;
  resumeMicrophone?: () => void;
  microphone?: AudioDeviceChoice;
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
  private readonly speaker = new Speaker(view => this.update(view));
  private attemptId?: string;
  private retryAttemptId?: string;
  private connected = false;
  private stopped = false;
  private approved = false;
  private poll?: number;
  private changed = false;
  private expiry?: number;
  private view: CallView = { phase: "preparing" };

  constructor(
    private readonly socket: Socket,
    private readonly scope: ConversationScope,
    private readonly render: (view: CallView) => void,
    video: boolean,
    private readonly restart: () => void,
  ) {
    this.tab = socket.id;
    if (video) this.camera = new Camera(localVideo => this.update({ localVideo }), this.refresh);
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
    this.speaker.start();
    this.update({
      microphoneState: this.microphone.state, toggleMicrophone: this.toggleMicrophone,
      toggleCamera: this.camera && this.toggleCamera, switchCamera: this.camera && this.switchCamera,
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

  private selectMicrophone = async (id: string) => {
    await this.microphone.request(id);
    this.update({ microphoneState: this.microphone.state });
  };

  private subscribe = (track: RemoteTrack) => {
    if (this.camera && !this.stopped && track.source === Track.Source.Camera) this.remoteCamera = track;
    if (this.stopped || track.kind !== Track.Kind.Audio) return;
    this.speaker.attach(track.mediaStreamTrack);
  };

  private detach = (track: RemoteTrack) => {
    if (track === this.remoteCamera) {
      this.remoteCamera = undefined;
      this.update({ remoteVideo: undefined });
      return;
    }
    this.speaker.detach(track.mediaStreamTrack);
  };

  private update(change: Partial<CallView>) {
    if (this.stopped) return;
    this.view = { ...this.view, ...change };
    this.view.resumeMicrophone = this.microphone.resumeAudio;
    if (this.view.toggleMicrophone) this.view.microphone = { ...this.microphone.device, select: this.selectMicrophone };
    this.render(this.view);
  }

  private async connect({ token, url }: NonNullable<CallState["connection"]>) {
    await this.room.connect(url, token);
    if (this.stopped) return this.room.disconnect();
    this.connected = true;
    this.refresh();
  }

  // Send setup milestones promptly. Coalesce simultaneous changes and never
  // overlap acknowledgments, even if a camera frame arrives during a poll.
  private refresh = () => {
    if (this.stopped) return;
    this.changed = true;
    if (this.poll !== undefined) this.schedule(0);
  };

  private schedule(delay: number) {
    window.clearTimeout(this.poll);
    this.poll = window.setTimeout(() => void this.sync(), this.changed ? 0 : delay);
  }

  private async sync() {
    this.poll = undefined;
    this.changed = false;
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
      const input: unknown = await this.socket.timeout(this.approved ? 2_000 : 6_000).emitWithAck("call:sync", command);
      if (this.stopped) return;
      const reply = readCallReply(input, this.tab, this.socket.id, this.attemptId);
      if (!reply.ok && reply.reason !== "unavailable") return this.pause();
      if (!reply.ok || (this.approved && !reply.publish)) return this.interrupt();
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
          void this.microphone.publish(this.room.localParticipant, released).then(() => {
            if (this.microphone.sid !== command.participant?.microphone) this.refresh();
          }).catch(this.interrupt);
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
      this.schedule(reply.retryAllowed ? 750 : this.attemptId ? 250 : 100);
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
    this.speaker.stop();
    void this.room.disconnect();
  }
}
