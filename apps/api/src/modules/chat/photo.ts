import { photoLimit, photoTypes } from "@ollu/contracts";
import sharp from "sharp";

export async function photoType(data: Buffer) {
  if (data.length > photoLimit) return;
  try {
    const image = sharp(data, { failOn: "warning", limitInputPixels: 64_000_000 });
    const metadata = await image.metadata();
    const type = photoTypes.find((mime) => mime === `image/${metadata.format}`);
    if (!type || (metadata.pages ?? 1) !== 1) return;
    // A valid header alone cannot prove that the image decodes.
    await image.stats();
    return type;
  } catch {
    return;
  }
}
