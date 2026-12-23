// Only explicit choices follow a Guest through rematches and tab transfers.
// Device errors, pending permissions and playback failures belong to one call.
const controls = ["microphone", "sound"] as const;
type Control = (typeof controls)[number];
const unsaved = new Map<Control, boolean>();

export function isDisabled(control: Control) {
  try {
    return unsaved.get(control) ?? localStorage.getItem(`ollu.call.${control}`) === "off";
  } catch {
    return unsaved.get(control) ?? false;
  }
}

export function setDisabled(control: Control, disabled: boolean) {
  const key = `ollu.call.${control}`;
  try {
    if (disabled) localStorage.setItem(key, "off");
    else localStorage.removeItem(key);
    unsaved.delete(control);
  } catch {
    unsaved.set(control, disabled);
  }
}

export function resetCallPreferences() {
  for (const control of controls) setDisabled(control, false);
}
