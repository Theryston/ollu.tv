import { Track, type LocalParticipant, type LocalTrackPublication } from "livekit-client";

// Only a silent sender may reach the recorder before its track SID is acknowledged.
export class Microphone {
  private input?: MediaStreamTrack;
  private context?: AudioContext;
  private silence?: MediaStreamTrack;
  private publication?: LocalTrackPublication;
  private stopped = false;
  private replacing = false;

  get sid() {
    return this.publication?.trackSid;
  }

  get prepared() {
    return !this.input || !!this.sid;
  }

  async request() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (this.stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.input = stream.getAudioTracks()[0];
    } catch {
      // Missing input or declined permission leaves the participant receive-only.
    }
  }

  async publish(participant: LocalParticipant, released: string[]) {
    if (this.stopped || !this.input || !participant.permissions?.canPublish) return;
    if (!this.publication && !this.context) {
      const context = this.context = new AudioContext();
      await context.resume();
      if (this.stopped) return;
      const [silence] = context.createMediaStreamDestination().stream.getAudioTracks();
      if (!silence) throw new Error("No silent audio track");
      this.silence = silence;
      this.publication = await participant.publishTrack(silence, { source: Track.Source.Microphone, dtx: false });
      if (this.stopped) this.publication.track?.stop();
    }
    if (!this.publication?.track || !released.includes(this.publication.trackSid) || this.replacing || this.stopped) return;
    this.replacing = true;
    await this.publication.track.replaceTrack(this.input, { userProvidedTrack: true });
    if (this.stopped) this.input.stop();
    this.releaseSilence();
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
