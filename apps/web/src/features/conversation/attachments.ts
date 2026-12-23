import {
  chatSendReplySchema, finishOpeningReplySchema, reservedOpeningSchema,
  type ChatAttachment, type FinishOpening, type OpenAttachment, type ReserveAttachment, type UploadAttachment,
} from "@ollu/contracts";
import { ApiError, baseUrl, requestJson } from "@/lib/api";

type LoadedMedia = { file: Blob; prepare?: () => Promise<void>; displayed?: () => void; release?: () => Promise<void> };
export type OpenMedia = (id: string, attachment: ChatAttachment, signal: AbortSignal) => Promise<LoadedMedia>;

async function download(input: OpenAttachment, attachment: ChatAttachment, signal: AbortSignal) {
  const response = await fetch(`${baseUrl}/chat/attachments/open`, {
    method: "POST", credentials: "include", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("Cannot open attachment");
  const file = await response.blob();
  if (file.size !== attachment.bytes || file.type !== attachment.type) throw new Error("Invalid attachment");
  return file;
}

export async function fetchAttachment(
  input: ReserveAttachment, attachment: ChatAttachment, signal: AbortSignal, onDisplayed: () => void,
): Promise<LoadedMedia> {
  signal.throwIfAborted();
  if (!attachment.viewOnce) return { file: await download(input, attachment, signal) };

  // Even if the viewer closes during reservation, collect the id so we can release just that attempt.
  const post = { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" } } as const;
  const { openingId } = await requestJson("/chat/attachments/reserve", reservedOpeningSchema, {
    ...post, body: JSON.stringify(input), signal: AbortSignal.timeout(8_000),
  });
  const finish = (action: FinishOpening["action"]) => requestJson("/chat/attachments/finish", finishOpeningReplySchema, {
    ...post, body: JSON.stringify({ ...input, openingId, action } satisfies FinishOpening),
    keepalive: action !== "prepare",
    signal: action === "prepare" ? AbortSignal.any([signal, AbortSignal.timeout(8_000)]) : AbortSignal.timeout(8_000),
  });
  let released: Promise<void> | undefined;
  let shown = false;
  function release() {
    signal.removeEventListener("abort", release);
    if (shown) return Promise.resolve();
    // An abandoned opening also expires server-side if the connection is gone.
    return released ??= finish("release").then(() => {}, () => {});
  }
  async function confirm(action: "prepare" | "display") {
    try {
      await finish(action);
    } catch (error) {
      // Reconcile a lost reply only on this opening. Never fetch the file again.
      if (action === "prepare") signal.throwIfAborted();
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) throw error;
      await finish(action);
    }
  }
  async function prepare() {
    signal.throwIfAborted();
    const started = Date.now();
    await confirm("prepare");
    await new Promise(requestAnimationFrame);
    signal.throwIfAborted();
    if (released || document.hidden || Date.now() - started >= 25_000) throw new Error("Display expired");
  }
  function displayed() {
    if (shown || signal.aborted || released) return;
    shown = true;
    signal.removeEventListener("abort", release);
    // A visible frame spends the opening even if the viewer closes immediately.
    onDisplayed();
    void confirm("display").catch(() => {});
  }
  signal.addEventListener("abort", release, { once: true });
  try {
    signal.throwIfAborted();
    const file = await download({ ...input, openingId }, attachment, AbortSignal.any([signal, AbortSignal.timeout(115_000)]));
    return { file, prepare, displayed, release };
  } catch (error) {
    await release();
    throw error;
  }
}

export type AttachmentIssue = "invalidAttachment" | "largeVideo" | "longVideo";

export class InvalidAttachment extends Error {
  readonly issue: AttachmentIssue;
  constructor(issue: AttachmentIssue) {
    super(issue);
    this.issue = issue;
  }
}

// XMLHttpRequest exposes actual upload progress, including on a slow connection.
export function uploadAttachment(
  input: UploadAttachment, file: File, signal: AbortSignal, progress: (percent: number) => void,
) {
  signal.throwIfAborted();
  const body = new FormData();
  for (const [key, value] of Object.entries(input)) body.set(key, value);
  body.set("file", file, "attachment");
  return new Promise<unknown>((resolve, reject) => {
    const request = new XMLHttpRequest();
    const abort = () => request.abort();
    signal.addEventListener("abort", abort, { once: true });
    request.onloadend = () => signal.removeEventListener("abort", abort);
    request.upload.onprogress = ({ loaded, total }) => {
      if (total) progress(Math.floor(100 * loaded / total));
    };
    request.open("POST", `${baseUrl}/chat/attachments`);
    request.withCredentials = true;
    request.timeout = 120_000;
    request.responseType = "json";
    request.onerror = request.ontimeout = request.onabort = () => reject(new Error("Upload interrupted"));
    request.onload = () => {
      if (request.status === 400) return reject(new InvalidAttachment("invalidAttachment"));
      if (request.status === 413) return reject(new InvalidAttachment("largeVideo"));
      if (request.status === 422) return reject(new InvalidAttachment("longVideo"));
      const result = chatSendReplySchema.safeParse(request.response);
      if (request.status !== 200 || !result.success || !result.data.ok || !result.data.message.attachment) {
        return reject(new Error("Upload failed"));
      }
      resolve(result.data);
    };
    request.send(body);
  });
}
