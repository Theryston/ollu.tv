import { presenceCityKey, type PresenceView } from "@ollu/contracts";
import { cityName } from "@/features/presence/location-name";
import samples from "./country-points.json";
import { projection, type View } from "./view";

type Position = { x: number; y: number };
type Place = {
  id: string; country: string; city?: string; count: number;
  latitude: number; longitude: number;
};
type Marker = Position & Place;
const atlas: Record<string, number[]> = samples;

export function countryPlace(country: string, count: number): Place | undefined {
  const [longitude, latitude] = atlas[country] ?? [];
  if (longitude === undefined || latitude === undefined) return;
  return { id: country, country, count, latitude, longitude };
}

export function globeActivity({ countries, cities, origin, group }: PresenceView) {
  const self = origin.precision === "city" ? presenceCityKey(origin) : undefined;
  const remaining = { ...countries };
  const entries: Place[] = [];
  let viewer: Place | undefined;
  if (origin.precision !== "unknown") {
    const place = origin.precision === "city" ? origin : countryPlace(origin.country, 1);
    if (place) viewer = { ...place, id: "you", count: 1 };
    remaining[origin.country] = (remaining[origin.country] ?? 0) - 1;
  }

  // The viewer represents the whole local city. Account for its other Guests
  // before computing country-only markers, even when no city point is drawn.
  for (const city of cities) {
    const id = presenceCityKey(city);
    const peers = city.count - (id === self ? 1 : 0);
    remaining[city.country] = (remaining[city.country] ?? 0) - peers;
    if (id === self) continue;
    entries.push({ ...city, city: cityName(city), id });
  }

  // One country reference covers Guests without a visible city aggregate.
  for (const [country, peers] of Object.entries(remaining)) {
    if (peers <= 0) continue;
    const place = countryPlace(country, countries[country] ?? 0);
    if (place) entries.push(place);
  }
  const destinations = entries.filter((entry) => entry.country === group.countryRoom && entry.city && entry.count > 0);
  return { entries, destinations, viewer, target: group.countryRoom };
}

export function projectActivity(
  { entries, viewer: origin, target }: ReturnType<typeof globeActivity>,
  view: View, width: number, height: number, simplified: boolean,
) {
  const project = projection(view, width, height);
  const position = origin && project(origin.latitude, origin.longitude);
  const viewer = origin && position && { ...origin, ...position };
  const budget = width < 470 ? 96 : 192;
  const destinations: Marker[] = [];
  const primary: Marker[] = [];
  const extra: Marker[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const eligible = entry.country === target && entry.city !== undefined && entry.count > 0;
    const additional = seen.has(entry.country);
    if (simplified && !eligible && additional) continue;
    const point = project(entry.latitude, entry.longitude);
    if (!point) continue;
    // Separate overlapping tap targets in screen space, keeping the estimate intact.
    if (viewer && Math.hypot(viewer.x - point.x, viewer.y - point.y) < 14) {
      point.x = viewer.x + (viewer.x > 36 ? -24 : 24);
    }
    const marker = { ...entry, ...point };
    // Keep several cities in the selected room even on slower devices.
    if (eligible) {
      if (destinations.length < (simplified ? 12 : budget)) destinations.push(marker);
    } else if (additional) extra.push(marker);
    else primary.push(marker);
    seen.add(entry.country);
  }
  const points = destinations.concat(primary, extra).slice(0, budget);
  if (viewer) points.push(viewer);
  const routeStart = viewer ?? (origin && project(origin.latitude, origin.longitude, "route"));
  return { viewer, points, destinations, routeStart };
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
