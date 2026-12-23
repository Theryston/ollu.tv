// Only explicit choices follow a Guest through rematches and tab transfers.
// Device errors, pending permissions and playback failures belong to one call.
const controls = ["microphone", "sound", "camera"] as const;
type Control = (typeof controls)[number];
type Preference = Control | "facing";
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

export function resetCallPreferences() {
  setPreferredCamera("user");
  for (const control of controls) setDisabled(control, false);
}
