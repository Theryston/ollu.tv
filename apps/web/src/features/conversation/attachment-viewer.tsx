import { Skeleton } from "@/components/ui/skeleton";
import type { ChatAttachment } from "@ollu/contracts";
import { useMutation } from "@tanstack/react-query";
import { EyeOff, ImageIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { AttachmentMedia } from "./attachment-media";
import { AttachmentVideo } from "./attachment-video";
import type { OpenMedia } from "./attachments";
import { InlineAttachment } from "./inline-attachment";

type ViewerProps = { id: string; attachment: ChatAttachment; sent: boolean; open?: OpenMedia };

export function AttachmentViewer({ id, attachment, sent, open }: ViewerProps) {
  if (!attachment.viewOnce) return <InlineAttachment id={id} attachment={attachment} open={open} />;
  return <ViewOnceAttachment id={id} attachment={attachment} sent={sent} open={open} />;
}

function ViewOnceAttachment({ id, attachment, sent, open }: ViewerProps) {
  const t = useTranslations("conversation");
  const video = attachment.type.startsWith("video/");
  const Icon = video ? VideoIcon : ImageIcon;
  const active = useRef<AbortController | null>(null);
  const openedLabel = useRef<HTMLSpanElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const keepViewing = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const media = useMutation({
    mutationFn: ({ load, signal }: { load: OpenMedia; signal: AbortSignal }) => load(id, attachment, signal),
    gcTime: 0, retry: false, networkMode: "always",
  });
  const preparation = useMutation({
    mutationFn: (confirm: () => Promise<void>) => confirm(),
    gcTime: 0, retry: false, networkMode: "always",
  });
  useLayoutEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    if (visible) (confirming ? keepViewing : heading).current?.focus({ preventScroll: true });
  }, [visible, confirming]);
  // This commit removes visibility:hidden from the decoded frame. Until then
  // closing, transfer or a failed authorization releases the exclusive opening.
  useLayoutEffect(() => {
    if (visible && preparation.isSuccess && !failed) media.data?.displayed?.();
  }, [visible, preparation.isSuccess, failed, media.data]);

  function changeViewer(next: boolean) {
    active.current?.abort();
    media.reset();
    preparation.reset();
    setConfirming(false);
    setFailed(false);
    setVisible(next);
    if (next && open) {
      active.current = new AbortController();
      media.mutate({ load: open, signal: active.current.signal });
    }
  }

  async function fail() {
    const signal = media.variables?.signal;
    if (!preparation.isSuccess) await media.data?.release?.();
    if (signal && !signal.aborted) setFailed(true);
  }

  function prepare() {
    if (media.data?.prepare && preparation.isIdle) preparation.mutate(media.data.prepare, { onError: fail });
  }

  if (sent || (attachment.opened && !visible)) return (
    <span ref={openedLabel} tabIndex={-1}
      className="mb-1 flex items-center gap-2 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
      <Icon aria-hidden className="size-5" />{t(video ? "video" : "photo")} · {sent ? t("viewOnce") : t(video ? "openedVideoOnce" : "openedPhotoOnce")}
    </span>
  );

  const error = media.isError || failed;
  const loading = !media.data || !preparation.isSuccess;
  const title = t(video ? "openVideoOnce" : "openPhotoOnce");
  return (
    <Dialog open={visible} onOpenChange={next => {
      // Escape and backdrop taps dismiss the warning without spending another opening.
      if (!next && preparation.isSuccess) setConfirming(!confirming);
      else changeViewer(next);
    }}>
      <DialogTrigger asChild>
        <button type="button" aria-label={title} disabled={!open}
          className="group relative isolate mb-1 grid aspect-[5/3] w-[min(17rem,78cqw)] max-w-full cursor-pointer place-items-center overflow-hidden rounded-[10px] bg-neutral-800 text-white select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default [-webkit-touch-callout:none]">
          {/* The preview contains only coarse colors. No original is requested until activation. */}
          <span aria-hidden className="absolute -inset-6 -z-20 bg-linear-to-br from-primary/60 via-slate-700 to-teal-900 bg-cover bg-center blur-2xl"
            style={attachment.preview ? { backgroundImage: 'url("' + attachment.preview + '")' } : undefined} />
          <span aria-hidden className="absolute inset-0 -z-10 bg-black/45 transition-colors group-hover:bg-black/55" />
          <span className="grid justify-items-center gap-2 px-2 text-sm font-semibold text-balance">
            <span className="grid size-11 place-items-center rounded-full border border-white/45 bg-black/35">
              <EyeOff aria-hidden size={21} />
            </span>
            {title}
          </span>
        </button>
      </DialogTrigger>
      {open && (
        <DialogContent showCloseButton={!confirming} {...(!confirming && { "aria-describedby": undefined })}
          className={confirming ? undefined : "grid-cols-1 gap-3 p-3 sm:max-w-3xl sm:p-5"}
          onKeyDown={event => {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") event.preventDefault();
          }}
          onCloseAutoFocus={event => {
            if (!openedLabel.current) return;
            event.preventDefault();
            openedLabel.current.focus();
          }}>
          <DialogTitle ref={heading} tabIndex={-1} className={confirming ? "pr-0 text-xl" : "flex min-h-8 items-center gap-2 text-base outline-none"}>
            {confirming ? t(video ? "closeVideoTitle" : "closePhotoTitle") : <>
              <Icon aria-hidden className="size-5 shrink-0 text-primary" />
              {t(video ? "video" : "photo")} · {t("viewOnce")}
            </>}
          </DialogTitle>
          {visible && !confirming && error && (
            <div role="alert" className="grid justify-items-start gap-3">
              {t(video ? "videoFailed" : "photoFailed")}
              {!attachment.opened && <Button onClick={() => changeViewer(true)}>{t("retryAttachment")}</Button>}
            </div>
          )}
          {visible && !error && loading && <Skeleton className="aspect-video w-full max-w-lg bg-white/20" label={t(video ? "loadingVideo" : "loadingPhoto")} />}
          {visible && !error && media.data && (
            <div hidden={confirming} className={cn("select-none [-webkit-touch-callout:none] [-webkit-user-select:none]", loading && "invisible")}
              onContextMenu={event => event.preventDefault()} onCopy={event => event.preventDefault()}
              onDragStart={event => event.preventDefault()}>
              {video ? <AttachmentVideo file={media.data.file} confirming={confirming} onLoad={prepare} onError={fail}
                  className="max-h-[min(68dvh,calc(100dvh-9rem))]" /> :
                <AttachmentMedia file={media.data.file} alt={t("photo")} onLoad={prepare} onError={fail}
                  className="pointer-events-none max-h-[min(76dvh,calc(100dvh-6rem))] w-full rounded-lg object-contain" />}
            </div>
          )}
          {confirming && (
            <>
              <DialogDescription>{t("cannotReopen")}</DialogDescription>
              <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button ref={keepViewing} variant="outline" className="h-11" onClick={() => setConfirming(false)}>{t("keepViewing")}</Button>
                <Button variant="destructive" className="h-11 dark:bg-destructive" onClick={() => changeViewer(false)}>
                  {t(video ? "closeVideo" : "closePhoto")}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
