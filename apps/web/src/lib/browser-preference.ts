"use client";

import { useState, useSyncExternalStore } from "react";

function subscribeToStorage(update: () => void) {
  window.addEventListener("storage", update);
  return () => window.removeEventListener("storage", update);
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
  const [currentChoice, setCurrentChoice] = useState<Choice>();

  function select(value: Choice) {
    setCurrentChoice(value);
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // The current choice still works when browser storage is unavailable.
    }
  }

  return [currentChoice ?? savedChoice, select] as const;
}
