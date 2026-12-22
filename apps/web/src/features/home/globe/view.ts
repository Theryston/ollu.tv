import type { CountryRoom } from "@ollu/contracts";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { launchDuration } from "../use-search-expansion";
import countries from "./country-points.json";

export type View = { latitude: number; longitude: number; zoom: number };
type Point = Pick<View, "latitude" | "longitude">;
type Viewer = Point & { country: string; city?: string };
type Contact = { id: number; type: string; x: number; y: number };

export function radius(view: View, width: number, height: number) {
  return 0.435 * Math.min(width, height) * view.zoom;
}

const radians = Math.PI / 180;

// Orthographic projection shared by both renderers. Don't paint through the Earth.
export function projection(view: View, width: number, height: number) {
  const tilt = view.latitude * radians;
  const r = radius(view, width, height);
  return (latitude: number, longitude: number, purpose: "marker" | "fit" | "route" = "marker") => {
    const lat = latitude * radians;
    const lon = (longitude - view.longitude) * radians;
    const depth = Math.cos(lat) * Math.cos(lon);
    const behind = depth * Math.cos(tilt) + Math.sin(lat) * Math.sin(tilt) < 0;
    if (behind && purpose !== "route") return;
    const east = Math.cos(lat) * Math.sin(lon);
    const south = depth * Math.sin(tilt) - Math.sin(lat) * Math.cos(tilt);
    // A route from the far hemisphere enters at the horizon. Never move the
    // visitor's own marker to that edge or paint it through the globe.
    const distance = behind ? Math.hypot(east, south) : 1;
    if (distance < 1e-8) return;
    const x = width / 2 + r * east / distance;
    const y = height / 2 + r * south / distance;
    if (purpose !== "marker" || (x >= 0 && x < width && y >= 0 && y < height)) return { x, y };
  };
}

function roomView(room: CountryRoom): View {
  // Keep the original framing for Brazil and the US on narrow screens.
  if (room === "BR") return { latitude: -4, longitude: -53, zoom: 1.5 };
  if (room === "US") return { latitude: 34, longitude: -84, zoom: 1.5 };
  const [longitude, latitude] = countries[room];
  return { latitude: latitude!, longitude: longitude!, zoom: 1.5 };
}

const wrap = (angle: number) => ((angle % 360 + 540) % 360) - 180;
const minZoom = 0.75;
const maxZoom = 3;

function roomZoom(focus: View, room: CountryRoom, origin?: Viewer) {
  if (!origin || origin.country === room) return focus.zoom;
  // The canvas now extends under the interface. Leave the top and bottom
  // 18% (at least 66px in the shortest panel) clear on entry and reset.
  const point = projection(focus, 1, 1)(origin.latitude, origin.longitude, "fit");
  if (!point) return focus.zoom;
  const scale = Math.max(1, Math.abs(point.x - 0.5) / 0.46, Math.abs(point.y - 0.5) / 0.32);
  return Math.max(minZoom, focus.zoom / scale);
}

export function useGlobeView(room: CountryRoom, origin: Viewer | undefined, expanded: boolean, city?: Point, pairId?: string) {
  const focus = roomView(room);
  const initialZoom = roomZoom(focus, room, origin);
  const [view, setView] = useState<View>({ ...focus, zoom: initialZoom });
  const scene = pairId ?? (expanded ? `search-${room}` : room);
  const [exploring, setExploring] = useState<string>();
  const paused = exploring === scene;
  if (exploring && !paused) setExploring(undefined);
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

  function turnTo(target: View) {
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

  function reset() {
    setExploring(undefined);
    if (!expanded) turnTo({ ...focus, zoom: initialZoom });
  }
  const followRoom = useEffectEvent(reset);
  const settle = useEffectEvent(turnTo);
  useEffect(() => {
    if (expanded || paused) return;
    frame.current = requestAnimationFrame(() => followRoom());
    return () => cancelAnimationFrame(frame.current);
  }, [room, initialZoom, expanded, paused]);

  useEffect(() => {
    if (!expanded && !animated && frame.current) {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => followRoom());
    }
  }, [animated, expanded]);

  // Only the initial expansion brings the viewer into frame. Changing
  // countries while searching follows the next route without a new launch.
  const launchEnd = useRef(0);
  useEffect(() => {
    launchEnd.current = expanded ? performance.now() + launchDuration : 0;
  }, [expanded]);

  const { latitude, longitude } = city ?? focus;
  const viewerLat = origin?.latitude;
  const viewerLon = origin?.longitude;
  const near = origin?.city && city;
  const east = near ? Math.min(50, Math.max(-50, wrap(origin.longitude - longitude))) : 0;
  const north = near ? Math.min(40, Math.max(-40, origin.latitude - latitude)) : 0;
  useEffect(() => {
    if (!expanded || paused || !visible) return;
    if (pairId) {
      frame.current = requestAnimationFrame(() => settle({ latitude, longitude, zoom: 1.06 }));
      return () => cancelAnimationFrame(frame.current);
    }
    const start = performance.now();
    let previous = start;
    function track(now: number) {
      const time = Math.max(0, now - start);
      const drift = animated ? Math.sin(time / 2_800) : 0;
      const along = .26 - .12 * drift;
      const target = {
        latitude: Math.max(-90, Math.min(90, latitude + north * along + 1.8 * drift)),
        longitude: wrap(longitude + east * along + 5 * drift),
        zoom: 1.02,
      };
      // When the selected country is on the other hemisphere, turn the
      // actual globe first so the pulse can reach the real projected point.
      const launching = animated && now < launchEnd.current;
      if (launching && viewerLat !== undefined && viewerLon !== undefined) {
        target.latitude = viewerLat + Math.max(-40, Math.min(40, target.latitude - viewerLat));
        target.longitude = wrap(viewerLon + Math.max(-50, Math.min(50, wrap(target.longitude - viewerLon))));
      }
      const weight = animated ? 1 - Math.exp(-Math.max(0, now - previous) / (launching ? 175 : 330)) : 1;
      previous = now;
      setView((current) => ({
        latitude: current.latitude + (target.latitude - current.latitude) * weight,
        longitude: wrap(current.longitude + wrap(target.longitude - current.longitude) * weight),
        zoom: current.zoom + (target.zoom - current.zoom) * weight,
      }));
      frame.current = animated ? requestAnimationFrame(track) : 0;
    }
    frame.current = requestAnimationFrame(track);
    return () => cancelAnimationFrame(frame.current);
  }, [expanded, pairId, paused, visible, animated, latitude, longitude, east, north, viewerLat, viewerLon]);

  const zoom = useCallback((change: number | { scale: number }) => {
    setExploring(scene);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setView((current) => {
      const value = typeof change === "number" ? current.zoom + change : current.zoom * change.scale;
      const next = Math.max(minZoom, Math.min(maxZoom, value));
      return next === current.zoom ? current : { ...current, zoom: next };
    });
  }, [scene]);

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
    setExploring(scene);
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    setView((current) => ({
      ...current,
      latitude: Math.max(-90, Math.min(90, current.latitude + north)),
      longitude: wrap(current.longitude + east),
    }));
  }

  const contacts = useRef<Contact[]>([]);
  const moved = useRef(false);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    const active = contacts.current;
    if (event.button !== 0 || active.length >= 2) return;
    if (active[0] && (active[0].type !== "touch" || event.pointerType !== "touch")) return;
    moved.current = active.length > 0;
    active.push({ id: event.pointerId, type: event.pointerType, x: event.clientX, y: event.clientY });
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const point = contacts.current.find(({ id }) => id === event.pointerId);
    if (!point) return;
    const other = contacts.current.find((contact) => contact !== point);
    const dx = event.clientX - point.x;
    const dy = event.clientY - point.y;
    const surface = event.currentTarget;
    if (!moved.current && Math.hypot(dx, dy) < 4) return;
    moved.current = true;
    if (!surface.hasPointerCapture(event.pointerId)) surface.setPointerCapture(event.pointerId);
    const previous = other && Math.hypot(point.x - other.x, point.y - other.y);
    point.x = event.clientX;
    point.y = event.clientY;
    if (other) {
      // Keep both positions current so the remaining finger can resume dragging.
      const distance = Math.hypot(point.x - other.x, point.y - other.y);
      if (previous && distance) zoom({ scale: distance / previous });
      return;
    }
    const degrees = 140 / (Math.min(surface.clientWidth, surface.clientHeight) * view.zoom);
    rotate(-dx * degrees, dy * degrees);
  }

  function release(event: PointerEvent<HTMLElement>) {
    contacts.current = contacts.current.filter(({ id }) => id !== event.pointerId);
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
    view, reset, zoom, observe, animated, visible, paused,
    interactions: {
      ref: bindWheel,
      onKeyDown,
      onPointerDown,
      onPointerMove,
      onPointerCancel: release,
      onPointerUp: release,
      onPointerLeave: release,
      onClickCapture(event: MouseEvent<HTMLElement>) {
        if (moved.current) event.stopPropagation();
      },
    },
    canZoomIn: view.zoom < maxZoom,
    canZoomOut: view.zoom > minZoom,
  };
}
