import type { Sharp } from "sharp";

export async function attachmentPreview(image: Sharp) {
  // Only sixteen blurred, opaque pixels leave the server. Sharp strips metadata by default.
  const data = await image.autoOrient().flatten().resize(4, 4, { fit: "fill", kernel: "linear" })
    .blur(1).webp({ quality: 35 }).toBuffer();
  return `data:image/webp;base64,${data.toString("base64")}`;
}
