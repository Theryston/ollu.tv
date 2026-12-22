import { presenceCityKey, type PresenceView } from "@ollu/contracts";
import { cityName } from "@/features/presence/location-name";
import samples from "./country-points.json";
import { radius, type View } from "./view";

type Position = { x: number; y: number };
type Place = {
  id: string; country: string; city?: string; count: number;
  latitude: number; longitude: number;
};
type Marker = Position & Place;
const atlas: Record<string, number[]> = samples;
const radians = Math.PI / 180;

// Orthographic projection shared by both renderers. Don't paint through the Earth.
function projection(view: View, width: number, height: number) {
  const tilt = view.latitude * radians;
  const r = radius(view, width, height);
  return (latitude: number, longitude: number) => {
    const lat = latitude * radians;
    const lon = (longitude - view.longitude) * radians;
    const depth = Math.cos(lat) * Math.cos(lon);
    if (depth * Math.cos(tilt) + Math.sin(lat) * Math.sin(tilt) < 0) return;
    const x = width / 2 + r * Math.cos(lat) * Math.sin(lon);
    const y = height / 2 + r * (depth * Math.sin(tilt) - Math.sin(lat) * Math.cos(tilt));
    if (x >= 0 && x < width && y >= 0 && y < height) return { x, y };
  };
}

function countryPlace(country: string, count: number): Place | undefined {
  const [longitude, latitude] = atlas[country] ?? [];
  if (longitude === undefined || latitude === undefined) return;
  return { id: country, country, count, latitude, longitude };
}

export function globeActivity({ countries, cities, origin, group }: PresenceView) {
  const target = origin.precision !== "unknown" && origin.country !== group.countryRoom
    ? group.countryRoom : undefined;
  const self = origin.precision === "city" ? presenceCityKey(origin) : undefined;
  const remaining = { ...countries };
  const entries: Place[] = [];
  let viewer: Place | undefined;
  if (origin.precision !== "unknown") {
    const place = origin.precision === "city" ? origin : countryPlace(origin.country, 1);
    if (place) viewer = { ...place, id: "you", count: 1 };
    remaining[origin.country] = (remaining[origin.country] ?? 0) - 1;
  }

  // Keep full city counts on the labels, but never draw an arc to oneself.
  for (const city of cities) {
    const id = presenceCityKey(city);
    const peers = city.count - (id === self ? 1 : 0);
    if (!peers) continue;
    entries.push({ ...city, city: cityName(city), id });
    remaining[city.country] = (remaining[city.country] ?? 0) - peers;
  }

  // One country reference covers Guests without a visible city aggregate.
  if (target && !countries[target]) remaining[target] = 0;
  for (const [country, peers] of Object.entries(remaining)) {
    if (peers <= 0 && !(country === target && !countries[country])) continue;
    const place = countryPlace(country, countries[country] ?? 0);
    if (place) entries.push(place);
  }
  return { entries, viewer, target };
}

export function projectActivity(
  { entries, viewer: origin, target }: ReturnType<typeof globeActivity>,
  view: View, width: number, height: number, simplified: boolean,
) {
  const project = projection(view, width, height);
  const position = origin && project(origin.latitude, origin.longitude);
  const viewer = origin && position && { ...origin, ...position };
  const primary: Marker[] = [];
  const extra: Marker[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const additional = seen.has(entry.country);
    if (simplified && additional) continue;
    const point = project(entry.latitude, entry.longitude);
    if (!point) continue;
    // Separate overlapping tap targets in screen space, keeping the estimate intact.
    if (viewer && Math.hypot(viewer.x - point.x, viewer.y - point.y) < 14) {
      point.x = viewer.x + (viewer.x > 36 ? -24 : 24);
    }
    const marker = { ...entry, ...point };
    if (additional) extra.push(marker);
    else if (entry.country === target) primary.unshift(marker);
    else primary.push(marker);
    seen.add(entry.country);
  }
  const budget = width < 470 ? 96 : 192;
  const destinations = primary.concat(extra).slice(0, budget);
  const points = viewer ? [...destinations, viewer] : destinations;
  return { viewer, points, destinations };
}

export function previewArc(from: Position, to: Position, width: number, height: number) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const midX = (to.x + from.x) / 2;
  const midY = (to.y + from.y) / 2;
  // Turn steep routes inward so the line remains distinct from the illuminated rim.
  const direction = Math.abs(dy) > Math.abs(dx)
    ? Math.sign(dy) * (midX > width / 2 ? -1 : 1)
    : Math.sign(dx) * (midY < 30 ? -1 : 1);
  const bend = direction * Math.max(0.42, 24 / Math.max(1, Math.hypot(dx, dy)));
  const x = Math.max(0, Math.min(width, midX + bend * dy));
  const y = Math.max(0, Math.min(height, midY - bend * dx));
  return `M ${from.x} ${from.y} Q ${x} ${y} ${to.x} ${to.y}`;
}
