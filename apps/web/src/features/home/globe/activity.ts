import type { PresenceView } from "@ollu/contracts";
import samples from "./country-points.json";
import { radius, type View } from "./view";

type Position = { x: number; y: number };
type Marker = Position & { id: string; country: string; count: number };
const atlas: Record<string, number[][]> = samples;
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

export function globeActivity({ countries, origin, group }: PresenceView) {
  const target = origin.precision !== "unknown" && origin.country !== group.countryRoom
    ? group.countryRoom : undefined;
  const entries = Object.entries(countries);
  // Reserve the first destination point even while the selected country has no Guests.
  if (target && !countries[target]) entries.push([target, 0]);
  return { entries, origin, target };
}

export function projectActivity(
  { entries, origin }: ReturnType<typeof globeActivity>,
  view: View, width: number, height: number, simplified: boolean,
) {
  const project = projection(view, width, height);
  const destinations: Marker[] = [];
  const extra: Marker[] = [];
  let viewer: Marker | undefined;
  for (const [country, count] of entries) {
    const samples = atlas[country];
    if (!samples) continue;
    const local = origin.precision !== "unknown" && origin.country === country;
    if (local) {
      // The first sample is reserved for a country-level estimate.
      const [longitude, latitude] = samples[0] ?? [];
      const point = origin.precision === "city"
        ? project(origin.latitude, origin.longitude)
        : latitude !== undefined && longitude !== undefined && project(latitude, longitude);
      if (point) viewer = { ...point, country, count, id: "you" };
    }

    const others = count - (local ? 1 : 0);
    const density = count === 0 ? 1 : Math.ceil(Math.log2(others + 1));
    let rank = 0;
    let visible = 0;
    for (let index = 1; rank < density && index < samples.length; index++) {
      const [longitude, latitude] = samples[index] ?? [];
      if (longitude === undefined || latitude === undefined) continue;
      if (local && origin.precision === "city" &&
          latitude === origin.latitude && longitude === origin.longitude) continue;
      rank++;
      const point = project(latitude, longitude);
      if (!point) continue;
      const marker = { ...point, country, count, id: country + index };
      if (visible === 0) destinations.push(marker);
      else extra.push(marker);
      if (simplified) break;
      visible++;
    }
  }
  // Prioritize one point per visible country before filling in busy countries.
  const budget = width < 470 ? 96 : 192;
  const points = destinations.concat(extra.slice(0, Math.max(0, budget - destinations.length)));
  if (viewer) points.push(viewer);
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
