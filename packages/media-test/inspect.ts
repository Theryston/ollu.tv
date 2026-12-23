import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

// Decode to 8 kHz mono PCM. Count 20 ms windows in which each marker or
// sustained tone is audible, even if another participant is speaking over it.
function toneTimes(audio: Buffer, frequency: number) {
  const window = 160;
  const times: number[] = [];
  for (let start = 0; start + window * 2 <= audio.length; start += window * 2) {
    let sin = 0;
    let cos = 0;
    for (let i = 0; i < window; i++) {
      const sample = audio.readInt16LE(start + 2 * i) / 32768;
      const phase = 2 * Math.PI * i * frequency / 8000;
      sin += sample * Math.sin(phase);
      cos += sample * Math.cos(phase);
    }
    if (2 * Math.hypot(sin, cos) / window > 0.02) times.push(start / 16);
  }
  return times;
}

export function toneDurations(path: string, frequencies: number[]) {
  const audio = execFileSync("ffmpeg", [
    "-v", "error", "-i", path, "-vn", "-ar", "8000", "-ac", "1", "-f", "s16le", "pipe:1",
  ]);
  return frequencies.map(hz => toneTimes(audio, hz).length * 20);
}

// Only the uninterrupted synthetic fixtures promise a continuous tone. Gaps
// during setup, after departure or during a deliberate mute are not measured.
function largestGap(marker: number[], body: number[]) {
  const times = [...marker, ...body].sort((a, b) => a - b);
  let gap = 0;
  for (let i = 1; i < times.length; i++) gap = Math.max(gap, times[i]! - times[i - 1]! - 20);
  return gap;
}

export function inspect(path: string, video: boolean) {
  const streams = execFileSync("ffprobe", [
    "-v", "error", "-show_entries", "stream=codec_name,width,height", "-of", "csv=p=0", path,
  ], { encoding: "utf8" }).trim().split("\n").sort();
  assert.deepEqual(streams, video ? ["aac", "h264,1280,720"] : ["opus"]);

  const decode = (...args: string[]) => execFileSync("ffmpeg", [
    "-v", "error", "-i", path, ...args, "pipe:1",
  ]);
  const audio = decode("-vn", "-ar", "8000", "-ac", "1", "-f", "s16le");
  const [firstA, firstB, bodyA, bodyB] = [1200, 1600, 440, 880].map(hz => toneTimes(audio, hz));
  assert.ok(firstA && firstB && bodyA && bodyB);
  assert.ok(firstA[0]! < bodyA[0]! && firstB[0]! < bodyB[0]!, "Both tones must start with the marker");
  const durations = [firstA, firstB, bodyA, bodyB].map(times => times.length * 20);
  console.log(`${path} initial and sustained tones in ms: ${durations.join(", ")}`);
  const gaps = [largestGap(firstA, bodyA), largestGap(firstB, bodyB)];
  console.log(`Largest interior audio gaps in ms: ${gaps.join(", ")}`);
  assert.ok(gaps.every(ms => ms <= 500), "Unexpected audio gap in a continuous synthetic signal");
  assert.ok(durations.slice(0, 2).every(ms => ms >= 360), "Missing onset of a 400 ms marker");
  assert.ok(durations.slice(2).every(ms => ms >= 1500), "Missing sustained audio");

  if (!video) return;
  // Sample the middle of each half in every frame. Either participant can arrive first.
  const frames = decode("-an", "-vf", "format=rgb24,scale=2:1:flags=neighbor", "-f", "rawvideo");
  let yellow = 0, cyan = 0, pair = 0;
  const first = new Map<number, string>();
  for (let i = 0; i < frames.length; i += 6) {
    const colors = [i, i + 3].map(offset =>
      [...frames.subarray(offset, offset + 3)].map(value => Number(value > 150)).join(""),
    );
    colors.forEach((color, slot) => {
      if (color !== "000" && !first.has(slot)) first.set(slot, color);
    });
    if (colors.includes("110")) yellow++;
    if (colors.includes("011")) cyan++;
    if (colors.includes("100") && colors.includes("001")) pair++;
  }
  assert.deepEqual([...first.values()].sort(), ["011", "110"], "Each camera must open with its marker");
  console.log(`Initial yellow and cyan frames: ${yellow}, ${cyan}. Side-by-side red/blue frames: ${pair}`);
  assert.ok(yellow >= 8 && cyan >= 8, "Missing initial video marker");
  assert.ok(pair >= 45, "Both cameras should be visible side by side");
}
