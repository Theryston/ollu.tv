import { videoContainer, videoDurationLimit, videoLimit } from "@ollu/contracts";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";
import { z } from "zod";
import { attachmentPreview } from "./attachment-preview.js";

const run = promisify(execFile);
export class VideoTooLong extends Error {}

const metadata = z.object({
  format: z.object({ duration: z.coerce.number().nonnegative().optional() }),
  streams: z.array(z.object({
    index: z.int().nonnegative(),
    codec_name: z.string().optional(),
    codec_type: z.string(),
    pix_fmt: z.string().optional(),
    disposition: z.object({ attached_pic: z.number() }),
  })),
});

// Only allow standalone binary containers. Never let FFmpeg autodetect a
// playlist, external reference or still image masquerading as a video.
export async function inspectVideo(data: Buffer, viewOnce: boolean) {
  if (data.length > videoLimit) return;
  const formatHint = videoContainer(data);
  if (!formatHint) return;
  const demuxer = formatHint === "webm" ? "matroska" : formatHint === "mp4" ? "mov" : formatHint;
  // MP4 indexes can follow the media, so both tools need a private, seekable file.
  const directory = await mkdtemp(join(tmpdir(), "ollu-attachment-"));
  try {
    const file = join(directory, "upload");
    await writeFile(file, data);
    const input = ["-v", "error", "-protocol_whitelist", "file", "-f", demuxer, "-i", file];
    const probe = await run("ffprobe", [
      ...input, "-of", "json", "-show_entries",
      "format=duration:stream=index,codec_name,codec_type,pix_fmt:stream_disposition=attached_pic",
    ], { timeout: 10_000 });
    const { streams: tracks, format } = metadata.parse(JSON.parse(probe.stdout));
    const video = tracks.find(track => track.codec_type === "video" && !track.disposition.attached_pic);
    if (probe.stderr || !video?.codec_name) return;
    if (format.duration && format.duration > videoDurationLimit) throw new VideoTooLong();

    const audio = tracks.find(track => track.codec_type === "audio");
    const webm = demuxer === "matroska" && data.subarray(0, 64).includes("webm") &&
      ["vp8", "vp9"].includes(video.codec_name) && (!audio || audio.codec_name === "opus" || audio.codec_name === "vorbis");
    const mp4 = demuxer === "mov" && data.toString("latin1", 4, 8) === "ftyp" &&
      data.toString("latin1", 8, 12) !== "qt  " && video.codec_name === "h264" && (!audio || audio.codec_name === "aac");
    const convert = !(webm || mp4) || video.pix_fmt !== "yuv420p" || tracks.length !== (audio ? 2 : 1);
    const output = join(directory, "video.mp4");
    const frame = join(directory, "preview.rgb");
    const streams = ["-map", `0:${video.index}`, "-map", "0:a:0?"];
    // Decode the full source timeline even when a preview or conversion has its
    // own output limit. Streamed WebM can omit its duration entirely.
    const decode = await run("ffmpeg", [
      "-nostdin", "-xerror", "-threads", "2", ...input,
      ...streams, "-progress", "pipe:1", "-f", "null", "-",
      ...convert ? [
        ...streams, "-map_metadata", "-1", "-map_chapters", "-1",
        "-vf", "scale='min(1280,iw)':'min(1280,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v", "libx264", "-preset", "veryfast", "-threads", "2", "-pix_fmt", "yuv420p", "-fpsmax", "30",
        "-crf", "21", "-maxrate", "5M", "-bufsize", "5M", "-c:a", "aac", "-b:a", "128k", "-ac", "2",
        "-fs", String(videoLimit), "-movflags", "+faststart", output,
      ] : [],
      ...viewOnce ? [
        "-map", `0:${video.index}`, "-frames:v", "1", "-vf", "scale=4:4:flags=area",
        "-threads", "1", "-pix_fmt", "rgb24", "-f", "rawvideo", frame,
      ] : [],
    ], { timeout: convert ? 100_000 : 60_000 });
    if (decode.stderr || !/^frame=[1-9]/m.test(decode.stdout)) return;
    const elapsed = Number([...decode.stdout.matchAll(/^out_time_us=(\d+)$/gm)].at(-1)?.[1]);
    if (!elapsed) return;
    if (elapsed > videoDurationLimit * 1_000_000) throw new VideoTooLong();
    const preview = viewOnce
      ? await attachmentPreview(sharp(await readFile(frame), { raw: { width: 4, height: 4, channels: 3 } }))
      : undefined;
    if (!convert) return { type: webm ? "video/webm" : "video/mp4", data, preview } as const;
    const converted = await readFile(output);
    if (converted.length && converted.length < videoLimit) return { type: "video/mp4", data: converted, preview } as const;
  } catch (error) {
    if (error instanceof VideoTooLong) throw error;
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw error;
    return;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
