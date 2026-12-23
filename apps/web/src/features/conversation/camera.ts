import { Track, type LocalParticipant, type LocalTrackPublication } from "livekit-client";

export class Camera {
  private input?: MediaStreamTrack;
  private black?: MediaStreamTrack;
  private timer?: number;
  private publication?: LocalTrackPublication;
  private replacing = false;
  private stopped = false;

  constructor(private readonly preview: (track?: MediaStreamTrack) => void) {}

  get sid() {
    return this.publication?.trackSid;
  }

  get prepared() {
    return !this.input || !!this.sid;
  }

  async request() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: "user" }, height: { ideal: 720 } },
      });
      if (this.stopped) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      this.input = stream.getVideoTracks()[0];
      this.input?.addEventListener("ended", () => this.stop(), { once: true });
      this.preview(this.input);
    } catch {
      // A denied or missing camera leaves the microphone and incoming media available.
    }
  }

  async publish(participant: LocalParticipant, released: string[]) {
    const input = this.input;
    if (this.stopped || !input || !participant.permissions?.canPublish) return;
    if (!this.publication && !this.black) {
      // Publish black frames until the recorder has decoded this exact camera SID.
      const canvas = document.createElement("canvas");
      const { width, height } = input.getSettings();
      canvas.width = width || 640;
      canvas.height = height || 720;
      const context = canvas.getContext("2d");
      const [black] = canvas.captureStream(30).getVideoTracks();
      if (!context || !black) {
        black?.stop();
        return this.stop();
      }
      this.black = black;
      const paint = () => context.fillRect(0, 0, canvas.width, canvas.height);
      paint();
      this.timer = window.setInterval(paint, 1000 / 30);
      this.publication = await participant.publishTrack(black, { source: Track.Source.Camera, simulcast: false });
      if (this.stopped) this.publication.track?.stop();
    }
    if (!this.publication?.track || !released.includes(this.publication.trackSid) || this.stopped || this.replacing) return;
    this.replacing = true;
    await this.publication.track.replaceTrack(input, { userProvidedTrack: true });
    if (this.stopped) input.stop();
    this.releasePlaceholder();
  }

  private releasePlaceholder() {
    window.clearInterval(this.timer);
    this.black?.stop();
    this.black = undefined;
  }

  stop() {
    this.stopped = true;
    this.input?.stop();
    this.input = undefined;
    this.publication = undefined;
    this.releasePlaceholder();
    this.preview();
  }
}
