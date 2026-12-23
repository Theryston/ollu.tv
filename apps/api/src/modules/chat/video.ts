import { videoDurationLimit, videoLimit } from "@ollu/contracts";
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const run = promisify(execFile);
export class VideoTooLong extends Error {}

const metadata = z.object({
  format: z.object({ duration: z.coerce.number().positive().optional() }),
  streams: z.array(z.object({
    codec_name: z.string(),
    codec_type: z.string(),
    disposition: z.object({ attached_pic: z.literal(0) }),
  })),
});

function container(data: Buffer) {
  if (data.length < 12 || data.length > videoLimit) return;
  if (data.readUint32BE(0) === 0x1a45dfa3 && data.subarray(0, 64).includes("webm")) {
    return { type: "video/webm", demuxer: "webm", codecs: ["vp8", "vp9"] } as const;
  }
  if (data.toString("latin1", 4, 8) === "ftyp" && /^(isom|iso[2-9]|mp4[12]|avc1|M4V )$/.test(data.toString("latin1", 8, 12))) {
    return { type: "video/mp4", demuxer: "mov", codecs: ["h264"] } as const;
  }
}

export async function videoType(data: Buffer) {
  const media = container(data);
  if (!media) return;
  // MP4 indexes can follow the media, so both tools need a private, seekable file.
  const directory = await mkdtemp(join(tmpdir(), "ollu-attachment-"));
  try {
    const file = join(directory, "upload");
    await writeFile(file, data);
    const input = ["-v", "error", "-protocol_whitelist", "file", "-f", media.demuxer, "-i", file];
    const probe = await run("ffprobe", [
      ...input, "-of", "json", "-show_entries", "format=duration:stream=codec_name,codec_type:stream_disposition=attached_pic",
    ], { timeout: 10_000 });
    const { streams: tracks, format } = metadata.parse(JSON.parse(probe.stdout));
    const videos = tracks.filter((track) => track.codec_type === "video");
    if (probe.stderr || videos.length !== 1 || !media.codecs.some((codec) => codec === videos[0]?.codec_name)) return;
    if (format.duration && format.duration > videoDurationLimit) throw new VideoTooLong();
    // Streamed WebM may omit duration. Also check the actual decoded timeline.
    const decode = await run("ffmpeg", [
      "-nostdin", "-xerror", "-threads", "2", "-err_detect", "explode", ...input,
      "-map", "0:v:0", "-map", "0:a?", "-progress", "pipe:1", "-f", "null", "-",
    ], { timeout: 60_000 });
    if (decode.stderr || !/^frame=[1-9]/m.test(decode.stdout)) return;
    const elapsed = Number([...decode.stdout.matchAll(/^out_time_us=(\d+)$/gm)].at(-1)?.[1]);
    if (!elapsed) return;
    if (elapsed > videoDurationLimit * 1_000_000) throw new VideoTooLong();
    return media.type;
  } catch (error) {
    if (error instanceof VideoTooLong) throw error;
    if (error instanceof Error && "code" in error && error.code === "ENOENT") throw error;
    return;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
