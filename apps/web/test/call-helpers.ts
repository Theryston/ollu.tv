import type { Page } from "@playwright/test";

declare global {
  interface Window {
    syntheticMic?: MediaStreamTrack;
    noMicrophone?: boolean;
    setTone?: (frequency: number) => void;
    supplyCamera?: (video: MediaTrackConstraints | boolean) => Promise<MediaStream>;
    cameraRequested?: boolean;
    allowMicrophone?: () => void;
  }
}

export async function supplyMicrophone(page: Page, first: boolean, pending = false) {
  await page.addInitScript(({ first, pending }) => {
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (constraints?.video) {
        window.cameraRequested = true;
        if (window.supplyCamera) return window.supplyCamera(constraints.video);
        throw new DOMException("No camera", "NotFoundError");
      }
      if (window.noMicrophone) throw new DOMException("No input device", "NotFoundError");
      if (pending && !window.allowMicrophone) await new Promise<void>(resolve => { window.allowMicrophone = resolve; });
      const context = new AudioContext();
      const destination = context.createMediaStreamDestination();
      const tone = context.createOscillator();
      const volume = context.createGain();
      volume.gain.value = 0.25;
      tone.connect(volume).connect(destination);
      window.setTone = hz => { tone.frequency.value = hz; };
      const device = window.syntheticMic = destination.stream.getAudioTracks()[0];
      // Start the 400 ms marker when this source actually enters WebRTC.
      const replace = RTCRtpSender.prototype.replaceTrack;
      RTCRtpSender.prototype.replaceTrack = async function (track) {
        await replace.call(this, track);
        if (track === device) {
          tone.frequency.value = first ? 1200 : 1600;
          tone.frequency.setValueAtTime(first ? 440 : 880, context.currentTime + 0.4);
          tone.start();
        }
      };
      return destination.stream;
    };
  }, { first, pending });
}

export async function hears(page: Page, target: number) {
  return page.evaluate(async target => {
    const audio = document.querySelector("audio");
    if (!audio || audio.muted || audio.paused || !(audio.srcObject instanceof MediaStream)) return false;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(audio.srcObject).connect(analyser);
    await new Promise(resolve => setTimeout(resolve, 150));
    const spectrum = new Float32Array(analyser.frequencyBinCount);
    analyser.getFloatFrequencyData(spectrum);
    const peak = Math.max(...spectrum);
    const hz = spectrum.indexOf(peak) * context.sampleRate / analyser.fftSize;
    await context.close();
    return peak > -50 && Math.abs(hz - target) < 30;
  }, target);
}

export async function token(page: Page) {
  return (await page.context().cookies()).find(cookie => cookie.name === "ollu.guest")!.value;
}

export async function elapsed(page: Page) {
  const [minutes, seconds] = (await page.getByRole("timer").innerText()).split(":").map(Number);
  return minutes! * 60 + seconds!;
}
