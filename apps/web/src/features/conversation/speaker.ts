import { isDisabled, preferredAudioDevice, setDisabled, setPreferredAudioDevice } from "./call-preferences";

export type AudioDeviceChoice = {
  id: string;
  label?: string;
  failed: boolean;
  switching?: boolean;
  select: (id: string) => void;
  chooseOutput?: () => void;
};

export type SpeakerView = {
  speaker: AudioDeviceChoice;
  soundMuted: boolean;
  remoteAudio?: MediaStreamTrack;
  resumeSound?: () => void;
  toggleSound: () => void;
};

// Keep one player per Conversation. LiveKit can unmute its own attached
// elements when returning from the background, ignoring a local mute.
export class Speaker {
  private readonly player = new Audio();
  private current?: MediaStreamTrack;
  private switching = false;
  private failed = false;
  private blocked = false;
  private stopped = false;

  constructor(private readonly render: (view: SpeakerView) => void) {
    this.player.muted = isDisabled("sound");
  }

  start() {
    const saved = preferredAudioDevice("audiooutput");
    if (saved) void this.select(saved);
    else this.update();
  }

  private update() {
    if (this.stopped) return;
    const devices: MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> } = navigator.mediaDevices;
    const picker = devices?.selectAudioOutput?.bind(devices);
    this.render({
      speaker: {
        id: this.player.sinkId || "", failed: this.failed, switching: this.switching, select: this.select,
        chooseOutput: typeof this.player.setSinkId === "function" && picker ? () => this.choose(picker) : undefined,
      },
      soundMuted: this.player.muted, toggleSound: this.toggle, remoteAudio: this.current,
      resumeSound: this.blocked ? this.play : undefined,
    });
  }

  private async choose(picker: () => Promise<MediaDeviceInfo>) {
    try {
      const { deviceId } = await picker();
      await this.select(deviceId === "default" ? "" : deviceId);
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotAllowedError") return;
      this.failed = true;
      this.update();
    }
  }

  private select = async (id: string) => {
    if (this.stopped || this.switching) return;
    this.switching = true;
    this.failed = false;
    this.update();
    try {
      await this.player.setSinkId(id);
      if (!this.stopped) setPreferredAudioDevice("audiooutput", id);
    } catch {
      // Rejecting a switch leaves the current sink and mute choice intact.
      this.failed = true;
    } finally {
      this.switching = false;
      this.update();
      if (this.player.paused) this.play();
    }
  };

  attach(track: MediaStreamTrack) {
    if (this.stopped) return;
    this.current = track;
    this.player.srcObject = new MediaStream([track]);
    document.body.append(this.player);
    this.update();
    this.play();
  }

  private play = () => {
    const track = this.current;
    if (!track || this.stopped || this.player.muted || this.switching) return;
    if (this.blocked) {
      this.blocked = false;
      this.update();
    }
    void this.player.play().catch(() => {
      if (this.current !== track || this.player.muted) return;
      this.blocked = true;
      this.update();
    });
  };

  private toggle = () => {
    if (this.stopped) return;
    this.player.muted = !this.player.muted;
    this.blocked = false;
    setDisabled("sound", this.player.muted);
    this.update();
    this.play();
  };

  detach(track: MediaStreamTrack) {
    if (track !== this.current) return;
    this.current = undefined;
    this.blocked = false;
    this.player.pause();
    this.player.srcObject = null;
    this.player.remove();
    this.update();
  }

  stop() {
    this.stopped = true;
    if (this.current) this.detach(this.current);
  }
}
