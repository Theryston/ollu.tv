import { photoLimit, videoContainer, videoHeaderBytes, videoLimit } from "@ollu/contracts";

export type PreparedAttachment = {
  file: File;
  canConvert?: boolean;
  noPreview?: boolean;
};

// MIME types may be missing, generic, or inferred from the wrong extension.
// These are local preview hints only. The API checks and decodes the bytes.
function previewType(header: Uint8Array) {
  const prefix = String.fromCharCode(...header.subarray(0, 12));
  if (prefix.startsWith("\x89PNG")) return "image/png";
  if (prefix.startsWith("\xff\xd8\xff")) return "image/jpeg";
  if (prefix.startsWith("GIF8")) return "image/gif";
  if (prefix.startsWith("RIFF") && prefix.startsWith("WEBP", 8)) return "image/webp";
  if (prefix.startsWith("ftyp", 4)) {
    if (prefix.startsWith("avi", 8)) return "image/avif";
    if (/^(hei|hev|mif|msf)/.test(prefix.slice(8))) return "image/heic";
  }
  const format = videoContainer(header);
  if (format) return {
    mp4: "video/mp4", webm: "video/webm", avi: "video/x-msvideo", ogg: "video/ogg",
    flv: "video/x-flv", mpeg: "video/mpeg", mpegts: "video/mp2t",
  }[format];
}

// Render uncommon image formats locally, including SVG. Only the resulting
// pixels can reach the server, even if the source contains active content.
async function rasterize(file: File) {
  const image = new Image();
  const url = URL.createObjectURL(file);
  try {
    image.src = url;
    await image.decode();
    if (image.naturalWidth * image.naturalHeight > 64_000_000) return;
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.drawImage(image, 0, 0);
    const encode = (type: string) => new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.9));
    let pixels = await encode("image/png");
    if (pixels && pixels.size > photoLimit) pixels = await encode("image/webp");
    if (pixels?.size) return new File([pixels], "photo", { type: pixels.type });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function prepareAttachment(file: File): Promise<PreparedAttachment | "largePhoto" | "largeVideo" | "invalidAttachment"> {
  if (!file.size) return "invalidAttachment";
  const header = new Uint8Array(await file.slice(0, videoHeaderBytes).arrayBuffer());
  const detected = previewType(header);
  const type = detected ?? file.type;
  const preview = type === file.type ? file : new File([file], file.name, { type });
  if (type.startsWith("video/")) {
    if (file.size > videoLimit) return "largeVideo";
    return { file: preview, canConvert: !!detected };
  }
  if (file.size > photoLimit) return "largePhoto";
  if (detected && detected !== "image/heic") return { file: preview };
  const pixels = await rasterize(preview);
  if (!pixels) return "invalidAttachment";
  return pixels.size > photoLimit ? "largePhoto" : { file: pixels };
}
