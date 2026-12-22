"use client";

import { useState, useSyncExternalStore } from "react";

const preferenceChangeEvent = "ollu:preference-change";

function subscribeToStorage(update: () => void) {
  window.addEventListener("storage", update);
  window.addEventListener(preferenceChangeEvent, update);
  return () => {
    window.removeEventListener("storage", update);
    window.removeEventListener(preferenceChangeEvent, update);
  };
}

export function useBrowserPreference<Choice extends string>(
  key: string,
  isChoice: (value: unknown) => value is Choice,
) {
  const savedChoice = useSyncExternalStore(
    subscribeToStorage,
    () => {
      try {
        const value = window.localStorage.getItem(key);
        return isChoice(value) ? value : null;
      } catch {
        return null;
      }
    },
    // The server cannot tell whether the browser has a saved choice.
    () => undefined,
  );
  const [unsavedChoice, setUnsavedChoice] = useState<Choice>();

  function select(value: Choice) {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      setUnsavedChoice(value);
      return;
    }

    setUnsavedChoice(undefined);
    // Native storage events only reach other documents.
    window.dispatchEvent(new Event(preferenceChangeEvent));
  }

  return [unsavedChoice ?? savedChoice, select] as const;
}
