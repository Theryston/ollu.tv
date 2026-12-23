import type { CameraState } from "@ollu/contracts";
import { Track, type LocalParticipant, type LocalTrackPublication } from "livekit-client";
import { isDisabled, preferredCamera, setDisabled, setPreferredCamera, type Facing } from "./call-preferences";

export class Camera {
  private input?: MediaStreamTrack;
  private black?: MediaStreamTrack;
  private timer?: number;
  private publication?: LocalTrackPublication;
  private replacing = false;
  private stopped = false;
  private pending = false;
  private disabled = isDisabled("camera");
  private generation = 0;
  private facing = preferredCamera();
  private multiple = false;

  constructor(private readonly preview: (track?: MediaStreamTrack) => void) {}

  get sid() {
    return this.publication?.trackSid;
  }

  get prepared() {
    return !this.input || !!this.sid;
  }

  get state(): CameraState {
    if (this.disabled) return "off";
    if (this.pending) return "pending";
    if (!this.input) return "unavailable";
    return this.publication?.track?.mediaStreamTrack === this.input ? "live" : "pending";
  }

  get alternative(): Facing | undefined {
    if (!this.input || !this.multiple) return;
    return this.facing === "user" ? "environment" : "user";
  }

  toggle() {
    if (this.stopped) return;
    this.disabled = this.state === "live" || this.state === "pending";
    setDisabled("camera", this.disabled);
    if (this.disabled) this.releaseInput();
    else void this.request();
  }

  switchCamera() {
    const facing = this.alternative;
    if (this.stopped || !facing) return;
    // Mobile browsers may require the current capture to end before switching.
    this.releaseInput();
    void this.request(facing);
  }

  async request(switchTo?: Facing) {
    if (this.stopped || this.disabled || this.pending || this.input) return;
    const generation = ++this.generation;
    this.pending = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: switchTo ? { exact: switchTo } : { ideal: this.facing }, height: { ideal: 720 } },
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const [input] = stream.getVideoTracks();
      if (!input) return;
      this.input = input;
      input.addEventListener("ended", () => {
        if (this.input === input) this.releaseInput();
      }, { once: true });
      this.preview(input);
      const side = input.getSettings().facingMode;
      if (side === "user" || side === "environment") {
        this.facing = side;
        if (switchTo) setPreferredCamera(side);
        void this.checkDevices(input);
      }
    } catch {
      // A denied or missing camera leaves the microphone and incoming media available.
    } finally {
      if (generation === this.generation) this.pending = false;
    }
  }

  private async checkDevices(input: MediaStreamTrack) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (this.input === input) this.multiple = devices.filter(device => device.kind === "videoinput").length > 1;
    } catch {
      // Keep the current capture if the browser hides other devices.
    }
  }

  async publish(participant: LocalParticipant, released: string[]) {
    if (this.stopped || this.replacing || !participant.permissions?.canPublish) return;
    if (!this.publication && !this.black && this.input) {
      // Keep this sender and SID through switches. Only synthetic black frames may
      // reach it during setup, while the camera is off or after a device is lost.
      const canvas = document.createElement("canvas");
      const { width, height } = this.input.getSettings();
      canvas.width = width || 640;
      canvas.height = height || 720;
      const context = canvas.getContext("2d");
      const [black] = canvas.captureStream(30).getVideoTracks();
      if (!context || !black) {
        black?.stop();
        return this.releaseInput();
      }
      this.black = black;
      const paint = () => {
        if (!this.input || this.publication?.track?.mediaStreamTrack !== this.input) {
          context.fillRect(0, 0, canvas.width, canvas.height);
        }
      };
      paint();
      this.timer = window.setInterval(paint, 1000 / 30);
      const publication = await participant.publishTrack(black, { source: Track.Source.Camera, simulcast: false });
      if (this.stopped) return publication.track?.stop();
      this.publication = publication;
      return;
    }

    const { track, trackSid } = this.publication ?? {};
    const next = this.input ?? this.black;
    if (!next || !track || !trackSid || !released.includes(trackSid) || track.mediaStreamTrack === next) return;
    this.replacing = true;
    try {
      await track.replaceTrack(next, { userProvidedTrack: true });
      if (this.stopped || (next !== this.input && next !== this.black)) return next.stop();
      if (track.isMuted) await track.unmute();
    } finally {
      this.replacing = false;
    }
  }

  private releaseInput() {
    this.generation++;
    this.pending = false;
    this.multiple = false;
    this.input?.stop();
    this.input = undefined;
    this.preview();
  }

  stop() {
    this.stopped = true;
    this.releaseInput();
    this.publication = undefined;
    window.clearInterval(this.timer);
    this.black?.stop();
    this.black = undefined;
  }
}
