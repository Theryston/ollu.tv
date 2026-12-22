import { useCallback, useLayoutEffect, useRef } from "react";

export const launchDuration = 960;

const centerX = (box: DOMRect) => box.left + box.width / 2;
const centerY = (box: DOMRect) => box.top + box.height / 2;

function launchPulse(pulse: HTMLElement, surface: HTMLElement, button: DOMRect) {
  const position = (box: DOMRect) => `translate(${centerX(box)}px, ${centerY(box)}px) translate(-50%, -50%)`;
  const launch = position(button);
  const land = "var(--viewer-position)";
  const animation = pulse.animate([
    { transform: launch, opacity: 1, width: `${button.width}px`, height: `${button.height}px`,
      borderRadius: "6px", easing: "cubic-bezier(.45,0,.18,1)" },
    { transform: launch, opacity: 1, width: "14px", height: "14px", borderRadius: "50%",
      offset: .31, easing: "cubic-bezier(.5,.05,.25,1)" },
    { transform: land, opacity: 1, offset: .74 },
    { transform: land + " scale(6)", opacity: 0 },
  ], launchDuration);

  // The camera and the expanding surface move independently. Follow the
  // rendered marker through the burst, including when it enters the frame.
  function follow() {
    if (animation.playState !== "running") return;
    const viewer = surface.querySelector("[data-viewer]")?.getBoundingClientRect();
    pulse.style.setProperty("--viewer-position", viewer ? position(viewer) : launch);
    pulse.style.visibility = viewer || (animation.effect?.getComputedTiming().progress ?? 0) < .31 ? "" : "hidden";
    requestAnimationFrame(follow);
  }
  follow();
  return animation;
}

function expand(figure: HTMLElement) {
  const surface = figure.querySelector<HTMLElement>("[role=application]");
  const form = figure.parentElement?.querySelector<HTMLElement>("[data-entry-form]");
  const start = form?.querySelector<HTMLElement>("[data-start]");
  const preview = figure.getBoundingClientRect();
  const previous = surface?.getBoundingClientRect();
  const button = start?.getBoundingClientRect();
  figure.dataset.expanded = "";
  if (!surface || !previous || !form || !button || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return [];
  }

  // Resize the live graphics surface once. Invert the change with a uniform
  // scale so the sphere stays round throughout the move to full screen.
  const full = surface.getBoundingClientRect();
  const scale = Math.min(previous.width, previous.height) / Math.min(full.width, full.height);
  const dx = centerX(previous) - centerX(full);
  const dy = centerY(previous) - centerY(full);
  const from = `translate(${dx}px, ${dy}px) scale(${scale})`;
  const clip = `inset(${preview.top}px ${innerWidth - preview.right}px ${innerHeight - preview.bottom}px ${preview.left}px)`;
  const motion: KeyframeAnimationOptions = {
    delay: 180, duration: 740, easing: "cubic-bezier(.24,.78,.25,1)", fill: "backwards",
  };
  const pulse = figure.querySelector<HTMLElement>("[data-pulse]")!;
  const backdrop = figure.querySelector<HTMLElement>("[data-backdrop]")!;
  return [
    surface.animate([{ transform: from }, { transform: "none" }], motion),
    backdrop.animate([{ clipPath: clip }, { clipPath: "inset(0)" }], motion),
    form.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(12px) scale(.96)" }], 300),
    ...Array.from(figure.querySelectorAll("figcaption, [data-search-actions], [data-navigation]"), (node) =>
      node.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 360, duration: 280, fill: "backwards" })),
    launchPulse(pulse, surface, button),
  ];
}

export function useSearchExpansion(expanded: boolean, settled: boolean, observe: (panel: HTMLElement) => () => void) {
  const figure = useRef<HTMLElement | null>(null);
  const entrance = useRef<Animation[]>([]);
  const panel = useCallback((element: HTMLElement) => {
    figure.current = element;
    return observe(element);
  }, [observe]);

  useLayoutEffect(() => {
    const element = figure.current;
    if (!expanded || !element) return;
    entrance.current = expand(element);

    // Keep the canvas and its live controls mounted. Leave body-level portals
    // available for the dialog that changes the Country Room and Mode.
    const background: HTMLElement[] = [];
    for (let node = element; node.parentElement && node.parentElement !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert) {
          sibling.setAttribute("inert", "");
          background.push(sibling);
        }
      }
    }
    const action = element.querySelector<HTMLButtonElement>("[data-search-actions] button");
    (action ?? element.querySelector<HTMLElement>("[role=application]"))?.focus({ preventScroll: true });
    return () => {
      for (const animation of entrance.current) animation.cancel();
      delete element.dataset.expanded;
      const entry = element.parentElement?.querySelector<HTMLButtonElement>("[data-start]");
      requestAnimationFrame(() => entry?.focus());
      for (const sibling of background) sibling.removeAttribute("inert");
    };
  }, [expanded]);

  useLayoutEffect(() => {
    if (settled) for (const animation of entrance.current) animation.cancel();
  }, [settled]);

  return panel;
}
