import { photoLimit, photoTypes } from "@ollu/contracts";
import sharp from "sharp";
import { attachmentPreview } from "./attachment-preview.js";

export async function inspectPhoto(data: Buffer, viewOnce: boolean) {
  if (data.length > photoLimit) return;
  try {
    const options = { failOn: "warning", limitInputPixels: 64_000_000 } as const;
    const image = sharp(data, { ...options, animated: true });
    const metadata = await image.metadata();
    const format = metadata.format === "heif" && metadata.compression === "av1" ? "avif" : metadata.format;
    const type = photoTypes.find((mime) => mime === `image/${format}`);
    if (!type) return;
    // Decode the full animation. A View-once preview uses its first frame alone.
    await image.stats();
    return { type, data, preview: viewOnce ? await attachmentPreview(sharp(data, options)) : undefined };
  } catch {
    return;
  }
}
