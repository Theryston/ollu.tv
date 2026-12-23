import { Skeleton } from "@/components/ui/skeleton";
import { chatTextLimit, chatTextSchema, videoDurationLimit } from "@ollu/contracts";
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
import { AttachmentMedia } from "./attachment-media";
import { prepareAttachment, type PreparedAttachment } from "./prepare-attachment";

const emojis = ["👋", "😊", "😂", "🥰", "😎", "😮", "😢", "🤔", "😅", "🤣", "👍", "🙌", "❤️", "🔥", "✨"];

export function Composer({ editable, send }: { editable: boolean; send?: SendChat }) {
  const t = useTranslations("conversation");
  const input = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number | null>(null);
  const hint = useId();
  const [draft, setDraft] = useState("");
  const selection = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const [viewOnce, setViewOnce] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [prepared, setPrepared] = useState<PreparedAttachment>();
  const attachment = prepared?.file;
  const video = attachment?.type.startsWith("video/");
  const [loaded, setLoaded] = useState(false);
  const [issue, setIssue] = useState<AttachmentIssue | "oneAttachment" | "largePhoto">();
  const tooLong = [...draft].length > chatTextLimit;
  const ready = !!send && !preparing && (!attachment || loaded) && (attachment && !draft.trim() && !tooLong || chatTextSchema.safeParse(draft).success);

  function select(files: FileList | null) {
    setViewOnce(false);
    setLoaded(false);
    setIssue(undefined);
    setPrepared(undefined);
    setPreparing(false);
    if (!files?.length) return;
    const version = ++selection.current;
    if (files.length > 1) return setIssue("oneAttachment");
    const file = files.item(0);
    if (!file) return setIssue("invalidAttachment");
    setPreparing(true);
    void prepareAttachment(file).catch(() => "invalidAttachment" as const).then(result => {
      if (selection.current !== version) return;
      setPreparing(false);
      if (typeof result === "string") setIssue(result);
      else setPrepared(result);
    });
  }

  function insert(emoji: string) {
    const box = input.current;
    if (!box) return;
    const { selectionStart, selectionEnd } = box;
    cursor.current = selectionStart + emoji.length;
    setDraft(draft.slice(0, selectionStart) + emoji + draft.slice(selectionEnd));
  }

  return (
    <form className="mx-2 mb-2 flex min-h-0 flex-col group-data-keyboard/room:mb-1 lg:mx-4 lg:mb-4" onSubmit={(event) => {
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
        input.current?.focus({ preventScroll: true });
      }
    }}>
      <input hidden type="file" ref={picker} accept="image/*,video/*" disabled={!send}
        onChange={(event) => {
          select(event.currentTarget.files);
          event.currentTarget.value = "";
        }} />
      {issue && <p role="alert" className="mb-1 text-sm text-destructive">{t(issue)}</p>}
      {preparing && <Skeleton label={t("preparingAttachment")} className="mb-1 h-16 w-24" />}
      {attachment && (
        <div className="mb-2 flex min-h-0 min-w-0 flex-wrap items-center gap-x-2 overflow-y-auto overscroll-contain rounded-lg border bg-muted p-1.5">
          {prepared.noPreview ? <p role="status" className="flex-1 text-sm">{t("convertVideo")}</p> :
          <AttachmentMedia file={attachment} alt={t(video ? "previewVideo" : "previewPhoto")}
            className="h-[clamp(60px,12dvh,112px)] max-w-[55%] rounded-md object-contain"
            onLoad={(seconds) => {
              if (seconds !== undefined && Number.isFinite(seconds) && seconds > videoDurationLimit) {
                setPrepared(undefined);
                setIssue("longVideo");
              } else setLoaded(true);
            }}
            onError={() => {
              if (prepared.canConvert) {
                setPrepared({ ...prepared, noPreview: true });
                setLoaded(true);
              } else {
                setPrepared(undefined);
                setIssue("invalidAttachment");
              }
            }} />}
          {!prepared.noPreview && <span className="text-sm font-medium">{t(video ? "video" : "photo")}</span>}
          <Button type="button" size="icon" className="ml-auto size-11" variant="ghost"
            aria-label={t(video ? "removeVideo" : "removePhoto")} onClick={() => { select(null); input.current?.focus({ preventScroll: true }); }}>
            <X aria-hidden />
          </Button>
          <label className="flex min-h-11 w-full cursor-pointer items-center gap-2 px-1 text-sm font-medium">
            <Checkbox className="size-5" disabled={!send} checked={viewOnce}
              onCheckedChange={(checked) => setViewOnce(checked === true)} />
            {t("viewOnce")}
          </label>
        </div>
      )}
      {tooLong && (
        <p id={hint} role="alert" className="mb-1 text-sm text-destructive">
          {t("tooLong", { limit: chatTextLimit })}
        </p>
      )}
      <div className="flex shrink-0 items-center gap-1 rounded-lg border border-input/65 bg-background p-1 text-muted-foreground has-[textarea:focus-visible]:border-input lg:p-1.5 [&_button]:size-11">
        <Button type="button" size="icon" variant="ghost" disabled={!send}
          aria-label={t("attach")} onClick={() => picker.current?.click()}>
          <Paperclip aria-hidden className="size-[19px]" />
        </Button>
        <Textarea ref={input} rows={1} disabled={!editable} value={draft}
          className="max-h-[min(24dvh,96px)] min-h-10 w-0 min-w-0 flex-1 resize-none border-0 px-1 text-foreground shadow-none focus-visible:ring-0 pointer-coarse:text-base dark:bg-transparent"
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
              input.current?.focus({ preventScroll: true });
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
        <Button size="icon" type="submit" disabled={!ready} aria-label={t("send")}
          onMouseDown={(event) => {
            if (input.current === document.activeElement) event.preventDefault();
          }}>
          <SendHorizontal aria-hidden className="size-[19px]" />
        </Button>
      </div>
    </form>
  );
}
