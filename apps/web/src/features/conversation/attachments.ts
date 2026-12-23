import {
  chatSendReplySchema, type ChatAttachment, type OpenAttachment, type UploadAttachment,
} from "@ollu/contracts";
import { baseUrl } from "@/lib/api";

export type OpenMedia = (id: string, attachment: ChatAttachment, signal: AbortSignal) => Promise<Blob>;

export async function fetchAttachment(input: OpenAttachment, attachment: ChatAttachment, signal: AbortSignal) {
  const response = await fetch(`${baseUrl}/chat/attachments/open`, {
    method: "POST", credentials: "include", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  if (!response.ok) throw new Error("Cannot open attachment");
  const file = await response.blob();
  if (file.size !== attachment.bytes || file.type !== attachment.type) throw new Error("Invalid attachment");
  return file;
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
