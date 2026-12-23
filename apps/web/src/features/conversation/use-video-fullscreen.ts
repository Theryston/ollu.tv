import { useLayoutEffect, useRef, useState } from "react";

export function useVideoFullscreen(onExpandedChange?: (expanded: boolean) => void) {
  const container = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Keep the bubble or dialog in place while its player is in the top layer.
  const [height, setHeight] = useState<number>();

  function exit() {
    const node = container.current;
    if (!node) return;
    if (document.fullscreenElement === node) {
      // The browser can also exit through its own controls or Android Back.
      void document.exitFullscreen().catch(() => {});
    } else {
      node.removeAttribute("popover");
      setHeight(undefined);
    }
  }

  async function toggle() {
    const node = container.current;
    if (!node) return;
    if (height !== undefined) return exit();
    setHeight(node.getBoundingClientRect().height);
    if (document.fullscreenEnabled && node.requestFullscreen) {
      try {
        await node.requestFullscreen();
        return;
      } catch {
        // The browser may restrict fullscreen to native video controls.
      }
    }
    if (!node.isConnected) return;
    // A manual popover escapes the chat's clipping and the dialog's transform
    // without moving the video, replacing its blob URL or opening a new modal.
    try {
      node.popover = "manual";
      node.showPopover();
      button.current?.focus({ preventScroll: true });
    } catch {
      node.removeAttribute("popover");
      setHeight(undefined);
    }
  }

  useLayoutEffect(() => {
    const node = container.current;
    if (height === undefined || !node) return;
    function changed() {
      if (document.fullscreenElement !== node) setHeight(undefined);
    }
    function keyDown(event: KeyboardEvent) {
      // Handle Escape before the View-once dialog's document listener.
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        exit();
      }
      if (event.key === "Tab") {
        const first = node?.querySelector("button");
        const last = button.current;
        if (document.activeElement !== (event.shiftKey ? first : last)) return;
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    node.addEventListener("fullscreenchange", changed);
    window.addEventListener("keydown", keyDown, true);
    onExpandedChange?.(true);
    return () => {
      node.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("keydown", keyDown, true);
      onExpandedChange?.(false);
    };
  }, [height, onExpandedChange]);

  return { container, button, height, expanded: height !== undefined, toggle };
}
