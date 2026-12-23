// Inspect the same file signatures for a browser preview and for the API's
// decoder selection. A recognized header still needs a complete server decode.
export const videoHeaderBytes = 377;

export function videoContainer(data: Uint8Array) {
  if (data.length < 12) return;
  const prefix = String.fromCharCode(...data.subarray(0, 12));
  const box = prefix.slice(4, 8);
  const brand = prefix.slice(8);
  if (prefix.startsWith("\x1a\x45\xdf\xa3")) return "webm";
  if (box === "ftyp" && !/^(avif|avis|hei.|hev.|mif.|msf.|jpeg|jxl )$/.test(brand)) return "mp4";
  if (["moov", "mdat", "wide", "free", "styp"].includes(box)) return "mp4";
  if (prefix.startsWith("RIFF") && brand === "AVI ") return "avi";
  if (prefix.startsWith("OggS")) return "ogg";
  if (prefix.startsWith("FLV")) return "flv";
  if (prefix.startsWith("\x00\x00\x01\xba")) return "mpeg";
  // MPEG transport packets start with a sync byte every 188 bytes.
  if (data[0] === 0x47 && data[188] === 0x47 && data[376] === 0x47) return "mpegts";
}
