import { useLayoutEffect, useRef, useState } from "react";

// The camera turns to the partner in 650ms. Grow the destination marker
// to the globe's projected rim, then unfold that circle into the room.
function reveal(room: HTMLElement) {
  const cameraDelay = 720;
  const circle = (radius: string) => `inset(calc(50% - ${radius}) calc(50% - ${radius}) round ${radius})`;
  const opening = room.animate([
    { clipPath: circle("0px"), easing: "cubic-bezier(.58,.02,.32,1)" },
    { clipPath: circle("46vmin"), offset: .47, easing: "cubic-bezier(.36,.02,.16,1)" },
    { clipPath: "inset(0 0 round 0)" },
  ], { duration: 860, delay: cameraDelay, fill: "backwards" });
  const animations = [opening];
  const stage = room.querySelector<HTMLElement>("[data-call-stage]");
  if (stage) {
    // Keep the speaker centered inside the globe until there is space for the chat.
    const screen = room.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const x = screen.left - frame.left + (screen.width - frame.width) / 2;
    const y = screen.top - frame.top + (screen.height - frame.height) / 2;
    const diameter = .92 * Math.min(screen.width, screen.height);
    const scale = Math.max(1, diameter / Math.max(1, Math.min(frame.width, frame.height)));
    animations.push(stage.animate([
      { transform: `translate(${x}px, ${y}px) scale(${scale})` },
      { transform: "none" },
    ], { delay: cameraDelay + 350, duration: 520, easing: "cubic-bezier(.35,0,.2,1)", fill: "backwards" }));
  }
  room.querySelectorAll("[data-enter]").forEach((element) => animations.push(element.animate([
    { transform: "translateY(14px)", opacity: 0 },
    { transform: "none", opacity: 1 },
  ], { delay: cameraDelay + 550, duration: 350, easing: "ease-out", fill: "backwards" })));
  return animations;
}

export function useConversationEntrance(globeReady: boolean) {
  const room = useRef<HTMLElement>(null);
  const [waiting, setWaiting] = useState(!globeReady);
  const skipped = useRef(false);
  // Only the first frame matters. Switching renderers later must not replay the match.
  if (waiting && globeReady) setWaiting(false);

  useLayoutEffect(() => {
    const element = room.current;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || skipped.current) return;
    if (waiting) {
      // A skipped entrance must stay skipped even if the globe loads later.
      const skip = () => {
        skipped.current = true;
        setWaiting(false);
      };
      if (motion.matches) return skip();
      // A missing texture must never block the controls indefinitely.
      const fallback = window.setTimeout(() => setWaiting(false), 1500);
      motion.addEventListener("change", skip);
      return () => {
        clearTimeout(fallback);
        motion.removeEventListener("change", skip);
      };
    }
    if (motion.matches) return;
    const animations = reveal(element);
    const skip = () => animations.forEach((animation) => animation.cancel());
    motion.addEventListener("change", skip);
    return () => {
      motion.removeEventListener("change", skip);
      skip();
    };
  }, [waiting]);

  return { room, waiting };
}
