import { useLayoutEffect, type RefObject } from "react";

export function useConversationViewport(room: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const element = room.current;
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const touch = window.matchMedia("(pointer: coarse)");
    let height = window.innerHeight;
    let width = window.innerWidth;

    const fit = () => {
      // Tapping a composer button can blur the textarea before the click.
      // Keep the button in place until the keyboard actually retracts.
      const typing = element.hasAttribute("data-keyboard") ||
        (document.activeElement instanceof HTMLTextAreaElement && element.contains(document.activeElement));
      // Some phones also resize the layout viewport. Keep its pre-keyboard height
      // while typing, but discard that measurement after rotation.
      if (!typing || !touch.matches || width !== window.innerWidth) {
        height = window.innerHeight;
        width = window.innerWidth;
      }
      // Ignore pinch zoom and small changes from the browser toolbar.
      const keyboard = typing && viewport.scale === 1 && height - viewport.height > 80;
      element.toggleAttribute("data-keyboard", keyboard);
      element.style.height = keyboard ? `${viewport.height}px` : "";
      element.style.top = keyboard ? `${viewport.offsetTop}px` : "";
    };
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    window.addEventListener("resize", fit);
    element.addEventListener("focusin", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      window.removeEventListener("resize", fit);
      element.removeEventListener("focusin", fit);
    };
  }, [room]);
}
