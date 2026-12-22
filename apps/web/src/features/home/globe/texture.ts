import { countryRoomSchema, type CountryRoom } from "@ollu/contracts";
import { radius, type View } from "./view";

export type Highlight = "sweep" | "pulse" | "steady" | undefined;

export const earthTexture = "/maps/earth.png";

// The atlas stores a one-based ISO code index in blue. Zero is unassigned.
const countries = [...countryRoomSchema.options].sort();
const indices = new Map(countries.map((country, index) => [country, index + 1]));

export function countryTints(room: CountryRoom, available: readonly CountryRoom[]) {
  const tints = new Float32Array(256);
  for (const country of available) tints[indices.get(country)!] = 0.42;
  tints[indices.get(room)!] = 1;
  return tints;
}

const radians = Math.PI / 180;
let sample: ((latitude: number, longitude: number) => CountryRoom | undefined) | undefined;

// Read the same exact texel as the shader without keeping a second full-size CPU raster.
export function preparePicking(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  const { naturalWidth: width, naturalHeight: height } = image;
  sample = (latitude, longitude) => {
    const x = Math.floor(width * (1.5 + longitude / (2 * Math.PI))) % width;
    const y = Math.min(height - 1, Math.floor(height * (0.5 - latitude / Math.PI)));
    context.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
    return countries[context.getImageData(0, 0, 1, 1).data[2]! - 1];
  };
}

export function countryAt(view: View, width: number, height: number, x: number, y: number) {
  if (!sample || x < 0 || y < 0 || x >= width || y >= height) return;
  const r = radius(view, width, height);
  const east = (x - width / 2) / r;
  const north = (height / 2 - y) / r;
  const depth = 1 - east * east - north * north;
  if (depth <= 0) return;
  const z = Math.sqrt(depth);
  const tilt = view.latitude * radians;
  const latitude = Math.asin(north * Math.cos(tilt) + z * Math.sin(tilt));
  const longitude = view.longitude * radians + Math.atan2(east, z * Math.cos(tilt) - north * Math.sin(tilt));
  return sample(latitude, longitude);
}
