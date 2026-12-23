import type { MicrophoneState } from "@ollu/contracts";
import { Track, type LocalParticipant, type LocalTrackPublication } from "livekit-client";
import { isDisabled, setDisabled } from "./call-preferences";

// Only a silent sender may reach the recorder before its track SID is acknowledged.
export class Microphone {
  private muted = isDisabled("microphone");
  private pending = false;
  private generation = 0;
  private input?: MediaStreamTrack;
  private context?: AudioContext;
  private silence?: MediaStreamTrack;
  private publication?: LocalTrackPublication;
  private stopped = false;
  private replacing = false;

  get state(): MicrophoneState {
    if (this.muted) return "muted";
    if (this.pending) return "pending";
    if (!this.input) return "unavailable";
    return this.publication?.track?.mediaStreamTrack === this.input ? "live" : "pending";
  }

  get sid() {
    return this.publication?.trackSid;
  }

  get prepared() {
    return this.muted || !this.input || !!this.sid;
  }

  toggle() {
    if (this.stopped) return;
    this.muted = this.state === "live" || this.state === "pending";
    setDisabled("microphone", this.muted);
    if (this.muted) {
      this.generation++;
      this.pending = false;
      // An enabled flag can reopen audio buffered during mute. End this
      // capture now and acquire a fresh source only on explicit unmute.
      this.input?.stop();
      this.input = undefined;
    } else {
      void this.request();
    }
  }

  async request() {
    if (this.stopped || this.muted) return;
    const generation = ++this.generation;
    this.pending = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (this.stopped || generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const [input] = stream.getAudioTracks();
      this.input = input;
      input?.addEventListener("ended", () => {
        if (this.input === input) this.input = undefined;
      }, { once: true });
    } catch {
      // Permission denial and missing hardware both leave the Guest receive-only.
    } finally {
      if (generation === this.generation) this.pending = false;
    }
  }

  async publish(participant: LocalParticipant, released: string[]) {
    if (this.stopped || !participant.permissions?.canPublish) return;
    if (!this.publication && !this.context) {
      if (this.muted || !this.input) return;
      const context = this.context = new AudioContext();
      await context.resume();
      if (this.stopped) return;
      // An unconnected destination can advance the player clock without sending RTP.
      const destination = context.createMediaStreamDestination();
      const zero = context.createConstantSource();
      zero.offset.value = 0;
      zero.connect(destination);
      zero.start();
      const [silence] = destination.stream.getAudioTracks();
      if (!silence) throw new Error("No silent audio track");
      this.silence = silence;
      this.publication = await participant.publishTrack(silence, { source: Track.Source.Microphone, dtx: false });
      if (this.stopped) this.publication.track?.stop();
    }
    // Keep the acknowledged SID and playout clock alive with silent RTP
    // while muted, waiting for permission or recovering a lost microphone.
    const input = this.input ?? this.silence;
    const { track, trackSid } = this.publication ?? {};
    if (!input || !track || !trackSid || !released.includes(trackSid) || this.replacing ||
      this.stopped || track.mediaStreamTrack === input) return;
    this.replacing = true;
    try {
      await track.replaceTrack(input, { userProvidedTrack: true });
      if (this.stopped || (input !== this.silence && this.input !== input)) return input.stop();
      // LiveKit mutes a user-provided track when its device disappears.
      if (track.isMuted) await track.unmute();
    } finally {
      this.replacing = false;
    }
  }

  private releaseSilence() {
    this.silence?.stop();
    void this.context?.close();
    this.context = undefined;
  }

  stop() {
    this.stopped = true;
    this.input?.stop();
    this.releaseSilence();
  }
}
