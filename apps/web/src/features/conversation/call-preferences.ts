// Only explicit choices follow a Guest through rematches and tab transfers.
// Device errors, pending permissions and playback failures belong to one call.
const controls = ["microphone", "sound", "camera"] as const;
type Control = (typeof controls)[number];
export type AudioDeviceKind = "audioinput" | "audiooutput";
type Preference = Control | "facing" | AudioDeviceKind;
export type Facing = "user" | "environment";
const unsaved = new Map<Preference, string | null>();

function read(control: Preference) {
  if (unsaved.has(control)) return unsaved.get(control);
  try {
    return localStorage.getItem(`ollu.call.${control}`);
  } catch {
    return null;
  }
}

function write(control: Preference, value: string | null) {
  const key = `ollu.call.${control}`;
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
    unsaved.delete(control);
  } catch {
    unsaved.set(control, value);
  }
}

export function isDisabled(control: Control) {
  return read(control) === "off";
}

export function setDisabled(control: Control, disabled: boolean) {
  write(control, disabled ? "off" : null);
}

export function preferredCamera(): Facing {
  return read("facing") === "environment" ? "environment" : "user";
}

export function setPreferredCamera(side: Facing) {
  write("facing", side === "environment" ? side : null);
}

export function preferredAudioDevice(kind: AudioDeviceKind) {
  return read(kind) || "";
}

export function setPreferredAudioDevice(kind: AudioDeviceKind, deviceId: string) {
  write(kind, deviceId || null);
}

export function resetCallPreferences() {
  setPreferredCamera("user");
  setPreferredAudioDevice("audioinput", "");
  setPreferredAudioDevice("audiooutput", "");
  for (const control of controls) setDisabled(control, false);
}
