import { useEffect, useEffectEvent } from "react";

export function useSearchHistory(controls: boolean, cancel: () => void) {
  const dismiss = useEffectEvent(cancel);
  useEffect(() => {
    if (!controls) return;
    // A phone opening the development server over HTTP has no randomUUID().
    const marker = crypto.getRandomValues(new Uint32Array(4)).join("-");
    window.history.pushState({ search: marker }, "");
    function back() {
      dismiss();
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) dismiss();
    }
    window.addEventListener("popstate", back);
    window.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("popstate", back);
      window.removeEventListener("keydown", escape);
      if (window.history.state?.search === marker) window.history.back();
    };
  }, [controls]);
}
