import type { ChatAttachment } from "@ollu/contracts";
import { useMutation } from "@tanstack/react-query";
import { ImageIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { OpenMedia } from "./attachments";

type MediaProps = {
  file: Blob;
  alt: string;
  className: string;
  onLoad?: (seconds?: number) => void;
  onError?: () => void;
};

export function AttachmentMedia({ file, alt, onLoad, ...props }: MediaProps) {
  const attach = useCallback((node: HTMLImageElement | HTMLVideoElement | null) => {
    if (!node) return;
    const url = URL.createObjectURL(file);
    node.src = url;
    return () => {
      if (node instanceof HTMLVideoElement) {
        node.pause();
        node.removeAttribute("src");
        node.load();
      }
      URL.revokeObjectURL(url);
    };
  }, [file]);
  if (file.type.startsWith("video/")) {
    return <video ref={attach} aria-label={alt} controls playsInline disablePictureInPicture
      controlsList="nodownload noremoteplayback" onLoadedData={(event) => onLoad?.(event.currentTarget.duration)} {...props} />;
  }
  // eslint-disable-next-line @next/next/no-img-element -- Temporary private blobs must stay in this tab.
  return <img ref={attach} alt={alt} onLoad={() => onLoad?.()} {...props} />;
}

type ViewerProps = { id: string; attachment: ChatAttachment; sent: boolean; open?: OpenMedia };

export function AttachmentViewer({ id, attachment, sent, open }: ViewerProps) {
  const t = useTranslations("conversation");
  const video = attachment.type.startsWith("video/");
  const Icon = video ? VideoIcon : ImageIcon;
  const active = useRef<AbortController | null>(null);
  const openedLabel = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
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
  // This commit removes visibility:hidden from the decoded frame. Until then
  // closing, transfer or a failed authorization releases the exclusive opening.
  useLayoutEffect(() => {
    if (visible && preparation.isSuccess && !failed) media.data?.displayed?.();
  }, [visible, preparation.isSuccess, failed, media.data]);

  function changeViewer(next: boolean) {
    active.current?.abort();
    media.reset();
    preparation.reset();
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

  if (attachment.viewOnce && (sent || (attachment.opened && !visible))) return (
    <span ref={openedLabel} tabIndex={-1}
      className="mb-1 flex items-center gap-2 rounded-sm text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring">
      <Icon aria-hidden className="size-5" />{t(video ? "video" : "photo")} · {sent ? t("viewOnce") : t(video ? "openedVideoOnce" : "openedPhotoOnce")}
    </span>
  );
  const error = media.isError || failed;
  const loading = !media.data || (attachment.viewOnce && !preparation.isSuccess);
  return (
    <Dialog open={visible} onOpenChange={changeViewer}>
      <DialogTrigger asChild>
        <Button variant="ghost" disabled={!open}
          className="mb-1 flex h-auto min-h-11 w-full justify-start bg-background/20 text-left whitespace-normal text-inherit hover:bg-background/30 hover:text-inherit">
          <Icon aria-hidden className="size-5" />{attachment.viewOnce
            ? t(video ? "openVideoOnce" : "openPhotoOnce") : t(video ? "openVideo" : "openPhoto")}
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent aria-describedby={undefined} className="sm:max-w-3xl"
          onCloseAutoFocus={(event) => {
            if (!openedLabel.current) return;
            event.preventDefault();
            openedLabel.current.focus();
          }}>
          <DialogTitle>{t(video ? "video" : "photo")}{attachment.viewOnce && ` · ${t("viewOnce")}`}</DialogTitle>
          {visible && error && (
            <div role="alert" className="grid justify-items-start gap-3">
              {t(video ? "videoFailed" : "photoFailed")}
              {!attachment.opened && <Button onClick={() => changeViewer(true)}>{t("retryAttachment")}</Button>}
            </div>
          )}
          {visible && !error && loading && <p role="status">{t(video ? "loadingVideo" : "loadingPhoto")}</p>}
          {visible && !error && media.data && (
            <AttachmentMedia file={media.data.file} alt={t(video ? "video" : "photo")} onError={fail}
              onLoad={() => {
                // Wait for a decoded image or first video frame, then show it only to the winning controller.
                if (media.data.prepare && preparation.isIdle) preparation.mutate(media.data.prepare, { onError: fail });
              }}
              className={`max-h-[72dvh] w-full rounded-lg object-contain${loading ? " invisible" : ""}`} />
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}
