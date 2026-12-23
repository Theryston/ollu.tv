import { chatTextLimit, chatTextSchema, photoLimit, photoTypes, videoDurationLimit, videoLimit, videoTypes } from "@ollu/contracts";
import { Paperclip, SendHorizontal, Smile, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import type { AttachmentIssue } from "./attachments";
import type { SendChat } from "./use-chat";
import { AttachmentMedia } from "./attachment-viewer";

const formats = [...photoTypes, ...videoTypes];
const emojis = ["👋", "😊", "😂", "🥰", "😎", "😮", "😢", "🤔", "😅", "🤣", "👍", "🙌", "❤️", "🔥", "✨"];

export function Composer({ editable, send }: { editable: boolean; send?: SendChat }) {
  const t = useTranslations("conversation");
  const input = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number | null>(null);
  const hint = useId();
  const [draft, setDraft] = useState("");
  const selection = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const disclosure = useId();
  const [viewOnce, setViewOnce] = useState(false);
  const [attachment, setAttachment] = useState<File>();
  const video = attachment?.type.startsWith("video/");
  const [loaded, setLoaded] = useState(false);
  const [issue, setIssue] = useState<AttachmentIssue | "oneAttachment" | "largePhoto">();
  const tooLong = [...draft].length > chatTextLimit;
  const ready = !!send && (!attachment || loaded) && (attachment && !draft.trim() && !tooLong || chatTextSchema.safeParse(draft).success);

  function select(files: FileList | null) {
    setViewOnce(false);
    setLoaded(false);
    setIssue(undefined);
    setAttachment(undefined);
    if (!files?.length) return;
    selection.current++;
    if (files.length > 1) return setIssue("oneAttachment");
    const file = files.item(0);
    if (!file || !file.size || !formats.some((mime) => mime === file.type)) return setIssue("invalidAttachment");
    if (file.type.startsWith("image/") && file.size > photoLimit) return setIssue("largePhoto");
    if (file.size > videoLimit) return setIssue("largeVideo");
    setAttachment(file);
  }

  function insert(emoji: string) {
    const box = input.current;
    if (!box) return;
    const { selectionStart, selectionEnd } = box;
    cursor.current = selectionStart + emoji.length;
    setDraft(draft.slice(0, selectionStart) + emoji + draft.slice(selectionEnd));
  }

  return (
    <form className="mx-2 mb-2 flex min-h-0 flex-col lg:mx-4 lg:mb-4" onSubmit={(event) => {
      event.preventDefault();
      const version = selection.current;
      const recover = (reason: AttachmentIssue) => {
        // A late rejection must never overwrite a newer draft.
        if (!input.current || input.current.value || selection.current !== version) return false;
        setIssue(reason);
        setDraft(draft);
        return true;
      };
      const media = attachment ? { file: attachment, viewOnce } : undefined;
      if (ready && send(draft.trim() ? draft : "", undefined, media, attachment ? recover : undefined)) {
        select(null);
        setDraft("");
        input.current?.focus();
      }
    }}>
      <input hidden type="file" ref={picker} accept={formats.join(",")} disabled={!send}
        onChange={(event) => {
          select(event.currentTarget.files);
          event.currentTarget.value = "";
        }} />
      {issue && <p role="alert" className="mb-1 text-sm text-destructive">{t(issue)}</p>}
      {attachment && (
        <div className="mb-2 flex min-h-0 min-w-0 flex-wrap items-center gap-x-2 overflow-y-auto overscroll-contain rounded-lg border bg-muted p-1.5">
          <AttachmentMedia file={attachment} alt={t(video ? "previewVideo" : "previewPhoto")}
            className="h-[clamp(60px,12dvh,112px)] max-w-[55%] rounded-md object-contain"
            onLoad={(seconds) => {
              if (seconds !== undefined && Number.isFinite(seconds) && seconds > videoDurationLimit) {
                setAttachment(undefined);
                setIssue("longVideo");
              } else setLoaded(true);
            }}
            onError={() => { setAttachment(undefined); setIssue("invalidAttachment"); }} />
          <span className="text-sm font-medium">{t(video ? "video" : "photo")}</span>
          <Button type="button" size="icon" className="ml-auto size-11" variant="ghost"
            aria-label={t(video ? "removeVideo" : "removePhoto")} onClick={() => { select(null); input.current?.focus(); }}>
            <X aria-hidden />
          </Button>
          <label className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-1 text-sm font-medium">
            <Checkbox className="size-5" disabled={!send} checked={viewOnce}
              aria-describedby={viewOnce ? disclosure : undefined}
              onCheckedChange={(checked) => {
                setViewOnce(checked === true);
                if (checked) requestAnimationFrame(() => {
                  document.getElementById(disclosure)?.scrollIntoView({ block: "nearest" });
                });
              }} />
            {t("viewOnce")}
          </label>
          {viewOnce && (
            <p id={disclosure} role="status" className="px-1 pb-1 text-sm text-muted-foreground">
              {t("onceDisclosure")}
            </p>
          )}
        </div>
      )}
      {tooLong && (
        <p id={hint} role="alert" className="mb-1 text-sm text-destructive">
          {t("tooLong", { limit: chatTextLimit })}
        </p>
      )}
      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-input/65 bg-background p-1 text-muted-foreground lg:p-1.5 [&_button]:size-11">
        <Button type="button" size="icon" variant="ghost" disabled={!send}
          aria-label={t("attach")} onClick={() => picker.current?.click()}>
          <Paperclip aria-hidden className="size-[19px]" />
        </Button>
        <Textarea ref={input} rows={1} disabled={!editable} value={draft}
          className="max-h-[min(24dvh,96px)] min-h-10 w-0 min-w-0 flex-1 resize-none border-0 px-1 text-foreground shadow-none dark:bg-transparent"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing ||
              window.matchMedia("(pointer: coarse)").matches) return;
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }}
          aria-label={t("message")} placeholder={t("message")}
          aria-invalid={tooLong} aria-describedby={tooLong ? hint : undefined} />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" disabled={!editable} aria-label={t("emoji")}>
              <Smile aria-hidden className="size-[19px]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="top" aria-label={t("emoji")}
            className="grid grid-cols-5 motion-reduce:animate-none"
            onCloseAutoFocus={(event) => {
              if (cursor.current === null) return;
              event.preventDefault();
              input.current?.focus();
              input.current?.setSelectionRange(cursor.current, cursor.current);
              cursor.current = null;
            }}>
            {emojis.map((emoji) => (
              <DropdownMenuItem className="size-11 justify-center text-xl" key={emoji} onSelect={() => insert(emoji)}>
                {emoji}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button size="icon" type="submit" disabled={!ready} aria-label={t("send")}>
          <SendHorizontal aria-hidden className="size-[19px]" />
        </Button>
      </div>
    </form>
  );
}
