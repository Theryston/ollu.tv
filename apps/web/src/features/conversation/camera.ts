import type { CameraState } from "@ollu/contracts";
import { Track, type LocalParticipant, type LocalTrackPublication } from "livekit-client";
import { isDisabled, preferredCamera, setDisabled, setPreferredCamera, type Facing } from "./call-preferences";

export class Camera {
  private input?: MediaStreamTrack;
  private output?: MediaStreamTrack;
  private context?: CanvasRenderingContext2D;
  private player?: HTMLVideoElement;
  private live = false;
  private timer?: number;
  private publication?: LocalTrackPublication;
  private stopped = false;
  private pending = false;
  private disabled = isDisabled("camera");
  private generation = 0;
  private facing = preferredCamera();
  private multiple = false;

  constructor(
    private readonly preview: (track?: MediaStreamTrack) => void,
    private readonly refresh: () => void,
  ) {}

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
    return this.live ? "live" : "pending";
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
    if (this.stopped || !participant.permissions?.canPublish) return;
    if (!this.output && this.input) {
      // Changing the sender's source can skip the first camera frames while
      // the encoder restarts. Keep one capture clock and SID for the call.
      const canvas = document.createElement("canvas");
      const { width, height } = this.input.getSettings();
      canvas.width = width || 640;
      canvas.height = height || 720;
      const context = canvas.getContext("2d", { alpha: false });
      const [output] = canvas.captureStream(30).getVideoTracks();
      if (!context || !output) {
        output?.stop();
        return this.releaseInput();
      }
      this.context = context;
      this.output = output;
      this.paint();
      this.timer = window.setInterval(this.paint, 1000 / 30);
      const publication = await participant.publishTrack(output, { source: Track.Source.Camera, simulcast: false });
      if (this.stopped) return publication.track?.stop();
      this.publication = publication;
      this.refresh();
      return;
    }

    if (!this.sid || !released.includes(this.sid) || !this.input) return this.blank();
    if (this.player) return;
    const player = this.player = document.createElement("video");
    player.muted = true;
    player.playsInline = true;
    player.srcObject = new MediaStream([this.input]);
    try {
      await player.play();
      if (player === this.player) this.paint();
    } catch {
      if (player === this.player) this.releaseInput();
    }
  }

  private paint = () => {
    const { context, player, input } = this;
    if (!context) return;
    const { canvas } = context;
    if (!input || input.readyState !== "live" || input.muted || !player ||
      player.paused || player.readyState < player.HAVE_CURRENT_DATA || !player.videoWidth || !player.videoHeight) {
      context.fillRect(0, 0, canvas.width, canvas.height);
      this.live = false;
      return;
    }
    // Follow orientation and facing changes without stretching the image.
    if (canvas.width !== player.videoWidth) canvas.width = player.videoWidth;
    if (canvas.height !== player.videoHeight) canvas.height = player.videoHeight;
    context.drawImage(player, 0, 0);
    if (!this.live) this.refresh();
    this.live = true;
  };

  private blank() {
    if (this.player) {
      this.player.pause();
      this.player.srcObject = null;
      this.player = undefined;
    }
    this.paint();
  }

  private releaseInput() {
    this.generation++;
    this.pending = false;
    this.multiple = false;
    this.input?.stop();
    this.input = undefined;
    this.blank();
    this.preview();
  }

  stop() {
    this.stopped = true;
    this.releaseInput();
    this.publication = undefined;
    window.clearInterval(this.timer);
    this.output?.stop();
    this.output = undefined;
    this.context = undefined;
  }
}
