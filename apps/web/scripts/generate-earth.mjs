// Run with Node, librsvg and ImageMagick. Pass Natural Earth's public domain
// v5.1.2 ne_50m_admin_0_map_units.geojson as the only argument.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const globe = new URL("../src/features/home/globe/", import.meta.url);
const points = JSON.parse(readFileSync(new URL("country-points.json", globe)));
const codes = Object.keys(points).sort();
const { features } = JSON.parse(readFileSync(process.argv[2]));
// This resolution puts every country reference, even MF and SX, in a distinct texel.
const width = 3328;
const height = width / 2;

function position([lon, lat]) {
  return [width * (180 + lon) / 360, height * (90 - lat) / 180];
}

const shapes = features.map(({ geometry, properties }) => {
  const rings = geometry.type === "Polygon" ? geometry.coordinates : geometry.coordinates.flat();
  const path = rings.map((ring) => {
    const vertices = ring.map((point) => position(point).map((v) => v.toFixed(2)).join(","));
    return "M" + vertices.join(" ") + "Z";
  }).join("");
  return { path, id: codes.indexOf(properties.ISO_A2_EH) + 1 };
});

function render(styles, fill) {
  const paths = shapes.map(({ path, id }) => `<path fill="${fill(id)}" d="${path}"/>`);
  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%"/><g fill-rule="evenodd" ${styles}>${paths.join("")}</g></svg>`;
  const maxBuffer = width * height * 3;
  const png = execFileSync("rsvg-convert", { input: svg, maxBuffer });
  return execFileSync("magick", ["png:-", "-depth", "8", "rgb:-"], { input: png, maxBuffer });
}

// Antialias only land and borders. Blending IDs produces unrelated countries.
const pixels = render('stroke-linejoin="round" stroke="#ffff00" stroke-width="1.95"', () => "#ff0000");
const ids = render('shape-rendering="crispEdges"', (id) => `rgb(0,0,${id})`);
for (let i = 0; i < pixels.length; i += 3) {
  pixels[i] = Math.round(pixels[i] / 17) * 17;
  pixels[i + 1] = Math.round(pixels[i + 1] / 17) * 17;
  pixels[i + 2] = ids[i + 2];
}

// Preserve one sample for islands and microstates smaller than a pixel.
const references = new Set();
for (const [code, point] of Object.entries(points)) {
  const [x, y] = position(point).map(Math.floor);
  const i = 3 * (y * width + x);
  if (references.has(i)) throw new Error("Shared country pixel for " + code);
  references.add(i);
  pixels[i] = 255;
  pixels[i + 2] = codes.indexOf(code) + 1;
}

const png = execFileSync("magick", [
  "-size", `${width}x${height}`, "-depth", "8", "rgb:-", "-strip",
  "-define", "png:compression-level=9", "-define", "png:compression-filter=1", "png24:-",
], { input: pixels });
writeFileSync(new URL("../public/maps/earth.png", import.meta.url), png);
