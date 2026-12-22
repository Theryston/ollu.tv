import type { CountryRoom } from "@ollu/contracts";
import { useTheme } from "next-themes";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { countryTints, earthTexture, preparePicking, type Highlight } from "./texture";
import { radius, type View } from "./view";

type MapProps = {
  view: View;
  room: CountryRoom;
  available: readonly CountryRoom[];
  highlight: Highlight;
  onReady: () => void;
  onFailure: () => void;
};

async function geography() {
  const image = new Image();
  image.src = earthTexture;
  await image.decode();
  preparePicking(image);
  const buffer = document.createElement("canvas");
  buffer.width = image.width;
  buffer.height = image.height;
  const context = buffer.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.drawImage(image, 0, 0, buffer.width, buffer.height);
  return context.getImageData(0, 0, buffer.width, buffer.height);
}

// Project the same Natural Earth mask as the WebGL surface. Only the alpha
// channel is needed here: CSS supplies the active theme's surface and ink.
function project(map: ImageData, frame: ImageData, view: View, tints: Float32Array, territory?: ImageData) {
  const { width, height } = frame;
  const r = radius(view, width, height);
  const tilt = view.latitude * Math.PI / 180;
  const center = view.longitude * Math.PI / 180;
  const sin = Math.sin(tilt);
  const cos = Math.cos(tilt);
  const step = Math.PI / 12;
  for (let row = 0; row < height; row++) {
    const y = (height / 2 - row - 0.5) / r;
    for (let col = 0; col < width; col++) {
      const x = (col + 0.5 - width / 2) / r;
      const depth = 1 - x * x - y * y;
      if (depth <= 0) continue;

      // Inverse orthographic projection. Wrap the antimeridian and clamp the poles.
      const z = Math.sqrt(depth);
      const lat = Math.asin(y * cos + z * sin);
      const lon = center + Math.atan2(x, z * cos - y * sin);
      const u = Math.floor(map.width * (1.5 + lon / (2 * Math.PI))) % map.width;
      const v = Math.min(map.height - 1, Math.floor(map.height * (0.5 - lat / Math.PI)));
      const offset = (v * map.width + u) * 4;
      const land = map.data[offset]!;
      const outline = map.data[offset + 1]!;
      const selected = tints[map.data[offset + 2]!]!;
      const grid = Math.min(
        Math.abs(lat - step * Math.round(lat / step)),
        Math.abs(lon - step * Math.round(lon / step)) * Math.cos(lat),
      );
      const line = Math.max(0, 1 - grid * r);
      const alpha = (row * width + col) * 4 + 3;
      if (territory && selected === 1) territory.data[alpha] = 138;
      frame.data[alpha] =
        land * 0.25 + selected * 79 + (line * 60 + outline * 0.66) * Math.min(1, z * 3);
    }
  }
}

export function CanvasMap({ view, room, available, highlight, onReady, onFailure }: MapProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const territory = useRef<HTMLCanvasElement>(null);
  const [map, setMap] = useState<ImageData>();
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let active = true;
    geography().then(
      (texture) => { if (active) setMap(texture); },
      () => { if (active) onFailure(); },
    );
    return () => { active = false; };
  }, [onFailure]);

  useLayoutEffect(() => {
    const element = canvas.current;
    if (!map || !element) return;
    const context = element.getContext("2d");
    if (!context) return onFailure();
    const tints = countryTints(room, available);
    const mask = territory.current?.getContext("2d");
    const color = getComputedStyle(element).getPropertyValue("--primary").trim();

    function tint(layer: CanvasRenderingContext2D, image: ImageData) {
      layer.putImageData(image, 0, 0);
      layer.globalCompositeOperation = "source-in";
      layer.fillStyle = color;
      layer.fillRect(0, 0, image.width, image.height);
    }

    const paint = (height: number) => {
      if (!element.clientHeight || !element.clientWidth) return;
      element.height = height;
      element.width = Math.round(height * element.clientWidth / element.clientHeight);
      const frame = context.createImageData(element.width, height);
      // A CSS gradient moves over just the selected land, without
      // reprojecting the world when the Guest pauses the camera.
      const selected = mask?.createImageData(element.width, height);
      project(map, frame, view, tints, selected);
      tint(context, frame);
      if (mask && selected) {
        mask.canvas.width = element.width;
        mask.canvas.height = height;
        tint(mask, selected);
      }
      onReady();
    };

    // Cap the number of pixels sampled during movement. Sharpen once at rest.
    let idle: number;
    const observer = new ResizeObserver(() => {
      clearTimeout(idle);
      paint(240);
      idle = window.setTimeout(() => paint(600), 120);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      clearTimeout(idle);
    };
  }, [map, view, room, available, resolvedTheme, onReady, onFailure, highlight]);

  return (
    <>
      <canvas aria-hidden ref={canvas} className="absolute inset-0 size-full" />
      {highlight && <canvas aria-hidden ref={territory} className="absolute inset-0 size-full" data-highlight={highlight} />}
    </>
  );
}
