import type { CountryRoom, VisitorOrigin } from "@ollu/contracts";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";

export type View = { latitude: number; longitude: number; zoom: number };

export function radius(view: View, width: number, height: number) {
  return 0.435 * Math.min(width, height) * view.zoom;
}

const radians = Math.PI / 180;

// Orthographic projection shared by both renderers. Don't paint through the Earth.
export function projection(view: View, width: number, height: number, clip = true) {
  const tilt = view.latitude * radians;
  const r = radius(view, width, height);
  return (latitude: number, longitude: number) => {
    const lat = latitude * radians;
    const lon = (longitude - view.longitude) * radians;
    const depth = Math.cos(lat) * Math.cos(lon);
    if (depth * Math.cos(tilt) + Math.sin(lat) * Math.sin(tilt) < 0) return;
    const x = width / 2 + r * Math.cos(lat) * Math.sin(lon);
    const y = height / 2 + r * (depth * Math.sin(tilt) - Math.sin(lat) * Math.cos(tilt));
    if (!clip || (x >= 0 && x < width && y >= 0 && y < height)) return { x, y };
  };
}

// Leave space for the other end of a Brazil–US arc on narrow screens.
export const roomViews = {
  BR: { latitude: -4, longitude: -53, zoom: 1.5 },
  US: { latitude: 34, longitude: -84, zoom: 1.5 },
} satisfies Record<CountryRoom, View>;

const wrap = (angle: number) => ((angle % 360 + 540) % 360) - 180;
const minZoom = 0.75;
const maxZoom = 3;

function roomZoom(room: CountryRoom, origin?: VisitorOrigin) {
  const focus = roomViews[room];
  if (origin?.precision !== "city" || origin.country === room) return focus.zoom;
  // Fit both ends in the shortest dimension without moving either marker.
  const point = projection(focus, 1, 1, false)(origin.latitude, origin.longitude);
  if (!point) return focus.zoom;
  const distance = Math.max(Math.abs(point.x - 0.5), Math.abs(point.y - 0.5));
  return distance > 0.46 ? focus.zoom * 0.46 / distance : focus.zoom;
}

export function useGlobeView(room: CountryRoom, origin?: VisitorOrigin) {
  const initialZoom = roomZoom(room, origin);
  const [view, setView] = useState<View>({ ...roomViews[room], zoom: initialZoom });
  const exploring = useRef<CountryRoom | null>(null);
  const frame = useRef(0);
  const [visible, setVisible] = useState(false);
  const [animated, setAnimated] = useState(false);
  const observe = useCallback((panel: HTMLElement) => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;
    const update = () => {
      const active = inView && !document.hidden;
      setVisible(active);
      setAnimated(active && !motion.matches);
    };
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry?.isIntersecting ?? false;
      update();
    });
    observer.observe(panel);
    document.addEventListener("visibilitychange", update);
    motion.addEventListener("change", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
      motion.removeEventListener("change", update);
    };
  }, []);

  function reset() {
    exploring.current = null;
    const target = { ...roomViews[room], zoom: initialZoom };
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    if (view.latitude === target.latitude && view.longitude === target.longitude && view.zoom === target.zoom) return;
    if (!animated) {
      setView(target);
      return;
    }
    const start = performance.now();
    function turn(time: number) {
      const progress = Math.max(0, time - start) / 650;
      if (progress >= 1) {
        frame.current = 0;
        setView(target);
        return;
      }
      const ease = progress * progress * (3 - 2 * progress);
      setView({
        latitude: view.latitude + (target.latitude - view.latitude) * ease,
        longitude: wrap(view.longitude + wrap(target.longitude - view.longitude) * ease),
        zoom: view.zoom + (target.zoom - view.zoom) * ease,
      });
      frame.current = requestAnimationFrame(turn);
    }
    frame.current = requestAnimationFrame(turn);
  }

  const followRoom = useEffectEvent(reset);
  useEffect(() => {
    if (exploring.current === room) return;
    frame.current = requestAnimationFrame(() => followRoom());
    return () => cancelAnimationFrame(frame.current);
  }, [room, initialZoom]);

  useEffect(() => {
    if (!animated && frame.current) {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => followRoom());
    }
  }, [animated]);

  const zoom = useCallback((delta: number) => {
    exploring.current = room;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setView((current) => {
      const next = Math.max(minZoom, Math.min(maxZoom, current.zoom + delta));
      return next === current.zoom ? current : { ...current, zoom: next };
    });
  }, [room]);

  const bindWheel = useCallback((surface: HTMLDivElement) => {
    function onWheel(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const unit = event.deltaMode;
      if (!event.deltaY || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      event.preventDefault();
      // Preserve small trackpad deltas and cap each wheel tick at one button step.
      const step = unit === WheelEvent.DOM_DELTA_PIXEL ? 100 : unit === WheelEvent.DOM_DELTA_LINE ? 3 : 1;
      zoom(-0.25 * Math.max(-1, Math.min(1, event.deltaY / step)));
    }

    surface.addEventListener("wheel", onWheel, { passive: false });
    return () => surface.removeEventListener("wheel", onWheel);
  }, [zoom]);

  function rotate(east: number, north: number) {
    exploring.current = room;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setView((current) => ({
      ...current,
      latitude: Math.max(-90, Math.min(90, current.latitude + north)),
      longitude: wrap(current.longitude + east),
    }));
  }

  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || !event.isPrimary) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    const surface = event.currentTarget;
    if (!surface.hasPointerCapture(event.pointerId)) {
      if (Math.hypot(dx, dy) < 4) return;
      if (event.pointerType === "touch" && Math.abs(dy) > Math.abs(dx)) return;
      surface.setPointerCapture(event.pointerId);
    }
    start.x = event.clientX;
    start.y = event.clientY;
    const degrees = 140 / (Math.min(surface.clientWidth, surface.clientHeight) * view.zoom);
    rotate(-dx * degrees, dy * degrees);
  }

  function stopDrag() {
    drag.current = null;
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    switch (event.key) {
      case "ArrowRight": rotate(10, 0); break;
      case "ArrowLeft": rotate(-10, 0); break;
      case "ArrowUp": rotate(0, 10); break;
      case "ArrowDown": rotate(0, -10); break;
      case "+":
      case "=": zoom(0.25); break;
      case "-": zoom(-0.25); break;
      case "Home": reset(); break;
      default: return;
    }
    event.preventDefault();
  }

  return {
    view, reset, zoom, observe, animated, visible,
    interactions: {
      ref: bindWheel,
      onKeyDown,
      onPointerDown,
      onPointerMove,
      onPointerCancel: stopDrag,
      onPointerUp: stopDrag,
      onPointerLeave: stopDrag,
    },
    canZoomIn: view.zoom < maxZoom,
    canZoomOut: view.zoom > minZoom,
  };
}
