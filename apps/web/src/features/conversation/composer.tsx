import { chatTextLimit, chatTextSchema, photoLimit, photoTypes } from "@ollu/contracts";
import { ImagePlus, SendHorizontal, Smile, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { Photo } from "./attachment-viewer";

const emojis = ["👋", "😊", "😂", "🥰", "😎", "😮", "😢", "🤔", "😅", "🤣", "👍", "🙌", "❤️", "🔥", "✨"];

export function Composer({ send }: { send?: (text: string, clientId?: string, file?: File) => boolean }) {
  const t = useTranslations("conversation");
  const input = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number | null>(null);
  const hint = useId();
  const [draft, setDraft] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File>();
  const [loaded, setLoaded] = useState(false);
  const [issue, setIssue] = useState<"invalidPhoto" | "onePhoto" | "largePhoto">();
  const tooLong = [...draft].length > chatTextLimit;
  const ready = !!send && (!photo || loaded) && (photo && !draft.trim() && !tooLong || chatTextSchema.safeParse(draft).success);

  function select(files: FileList | null) {
    setLoaded(false);
    setIssue(undefined);
    setPhoto(undefined);
    if (!files?.length) return;
    if (files.length > 1) return setIssue("onePhoto");
    const file = files.item(0);
    if (!file || !file.size || !photoTypes.some((mime) => mime === file.type)) return setIssue("invalidPhoto");
    if (file.size > photoLimit) return setIssue("largePhoto");
    setPhoto(file);
  }

  function insert(emoji: string) {
    const box = input.current;
    if (!box) return;
    const { selectionStart, selectionEnd } = box;
    cursor.current = selectionStart + emoji.length;
    setDraft(draft.slice(0, selectionStart) + emoji + draft.slice(selectionEnd));
  }

  return (
    <form className="mx-2 mb-2 lg:mx-4 lg:mb-4" onSubmit={(event) => {
      event.preventDefault();
      if (ready && send(draft.trim() ? draft : "", undefined, photo)) {
        select(null);
        setDraft("");
        input.current?.focus();
      }
    }}>
      <input hidden type="file" ref={picker} accept={photoTypes.join(",")} disabled={!send}
        onChange={(event) => {
          select(event.currentTarget.files);
          event.currentTarget.value = "";
        }} />
      {issue && <p role="alert" className="mb-1 text-sm text-destructive">{t(issue)}</p>}
      {photo && (
        <div className="mb-2 flex min-w-0 items-center gap-2 rounded-lg border bg-muted p-1.5">
          <Photo file={photo} alt={t("previewPhoto")} className="h-[clamp(44px,10dvh,100px)] max-w-[45%] rounded-md object-contain"
            onLoad={() => setLoaded(true)}
            onError={() => { setPhoto(undefined); setIssue("invalidPhoto"); }} />
          <span className="text-sm font-medium">{t("photo")}</span>
          <Button type="button" size="icon" className="ml-auto size-11" variant="ghost"
            aria-label={t("removePhoto")} onClick={() => { select(null); input.current?.focus(); }}>
            <X aria-hidden />
          </Button>
        </div>
      )}
      {tooLong && (
        <p id={hint} role="alert" className="mb-1 text-sm text-destructive">
          {t("tooLong", { limit: chatTextLimit })}
        </p>
      )}
      <div className="flex items-center gap-1 rounded-lg border border-input/65 bg-background p-1 text-muted-foreground lg:p-1.5 [&_button]:size-11">
        <Button type="button" size="icon" variant="ghost" disabled={!send}
          aria-label={t(send ? "attachPhoto" : "attach")} onClick={() => picker.current?.click()}>
          <ImagePlus aria-hidden className="size-[19px]" />
        </Button>
        <Textarea ref={input} rows={1} disabled={!send} value={draft}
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
            <Button type="button" size="icon" variant="ghost" disabled={!send} aria-label={t("emoji")}>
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
