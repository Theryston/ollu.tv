import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { z } from "zod";
import { AppConfig } from "../../config/config.module.js";

const run = promisify(execFile);
const media = z.object({
  format: z.object({ duration: z.coerce.number().positive() }),
  streams: z.array(z.object({
    codec_name: z.string(), width: z.number().optional(), height: z.number().optional(),
  })),
});

async function duration(path: string, signal: AbortSignal) {
  const result = await run("ffprobe", [
    "-v", "error", "-protocol_whitelist", "file", "-f", "mov", "-i", path,
    "-of", "json", "-show_entries", "format=duration:stream=codec_name,width,height",
  ], { signal });
  const { streams, format } = media.parse(JSON.parse(result.stdout));
  if (!streams.some(s => s.codec_name === "h264" && s.width === 1280 && s.height === 720) ||
    !streams.some(s => s.codec_name === "aac")) throw new Error("Unexpected recording format");
  return format.duration;
}

@Injectable()
export class VideoStorage implements OnModuleDestroy {
  private readonly storage;
  private readonly bucket;

  constructor(config: AppConfig) {
    this.storage = new S3Client({ ...config.storage, maxAttempts: 1 });
    this.bucket = config.storage.bucket;
  }

  onModuleDestroy() {
    this.storage.destroy();
  }

  async concatenate(keys: string[], key: string) {
    // Bound the entire job inside the database lease. Only server-generated,
    // relative names enter the manifest. The directory is private to this job.
    const signal = AbortSignal.timeout(540_000);
    const output = { Bucket: this.bucket, Key: key };
    const sources = createHash("sha256").update(JSON.stringify(keys)).digest("hex");
    // A worker may have finished the upload and crashed before linking it.
    try {
      const existing = await this.storage.send(new HeadObjectCommand(output), { abortSignal: signal });
      if (existing.ContentLength && existing.Metadata?.sources === sources &&
        existing.Metadata.bytes === String(existing.ContentLength)) return;
      throw new Error("Inconsistent video object");
    } catch (error) {
      if (!(error instanceof Error && error.name === "NotFound")) throw error;
    }
    const dir = await mkdtemp(join(tmpdir(), "ollu-recording-"));
    try {
      const files: string[] = [];
      let total = 0;
      for (const [index, Key] of keys.entries()) {
        const part = await this.storage.send(new GetObjectCommand({ Bucket: this.bucket, Key }), { abortSignal: signal });
        if (!(part.Body instanceof Readable)) throw new Error("No recording stream");
        const file = join(dir, `${index}.mp4`);
        await pipeline(part.Body, createWriteStream(file, { flags: "wx", mode: 0o600 }), { signal });
        if ((await stat(file)).size !== part.ContentLength) throw new Error("Partial recording download");
        total += await duration(file, signal);
        files.push(`file '${index}.mp4'`);
      }
      const manifest = join(dir, "parts.txt");
      const path = join(dir, "recording.mp4");
      await writeFile(manifest, files.join("\n") + "\n", { mode: 0o600 });
      // Copy the 720p H.264 stream. Rebuild the AAC timeline because each
      // encoder adds priming samples at the beginning of its own portion.
      await run("ffmpeg", [
        "-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file", "-f", "concat", "-safe", "1",
        "-i", manifest, "-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy",
        "-af", "aresample=async=1:first_pts=0", "-c:a", "aac", "-movflags", "+faststart", path,
      ], { signal });
      if (await duration(path, signal) + 0.1 < total) throw new Error("Incomplete recording");
      const { size } = await stat(path);
      const body = createReadStream(path);
      try {
        await this.storage.send(new PutObjectCommand({
          ...output, Body: body, ContentLength: size, ContentType: "video/mp4", CacheControl: "private, no-store",
          IfNoneMatch: "*", Metadata: { sources, bytes: String(size) },
        }), { abortSignal: signal });
      } catch (error) {
        // A previous PUT may have committed before its response was lost.
        if (!(error instanceof Error && error.name === "PreconditionFailed")) throw error;
      } finally {
        body.destroy();
      }
      const stored = await this.storage.send(new HeadObjectCommand(output), { abortSignal: signal });
      if (stored.ContentLength !== size || stored.Metadata?.sources !== sources) throw new Error("Recording upload not confirmed");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
