import type { ChatAttachment } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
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

type ViewerProps = { id: string; attachment: ChatAttachment; open: OpenMedia };

function Viewer({ id, attachment, open }: ViewerProps) {
  const t = useTranslations("conversation");
  const video = attachment.type.startsWith("video/");
  const [failed, setFailed] = useState(false);
  const media = useQuery({
    queryKey: ["attachment", id],
    queryFn: ({ signal }) => open(id, attachment, signal),
    gcTime: 0, retry: false, staleTime: Infinity, networkMode: "always",
  });
  if (media.isPending || media.isFetching) return <p role="status">{t(video ? "loadingVideo" : "loadingPhoto")}</p>;
  if (media.isError || failed) return (
    <div role="alert" className="grid justify-items-start gap-3">
      {t(video ? "videoFailed" : "photoFailed")}
      <Button onClick={() => { setFailed(false); void media.refetch(); }}>{t("retryAttachment")}</Button>
    </div>
  );
  return <AttachmentMedia file={media.data} alt={t(video ? "video" : "photo")} onError={() => setFailed(true)}
    className="max-h-[72dvh] w-full rounded-lg object-contain" />;
}

export function AttachmentViewer({ id, attachment, open }: Omit<ViewerProps, "open"> & { open?: OpenMedia }) {
  const t = useTranslations("conversation");
  const video = attachment.type.startsWith("video/");
  const Icon = video ? VideoIcon : ImageIcon;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" disabled={!open}
          className="mb-1 flex min-h-11 w-full justify-start bg-background/20 text-inherit hover:bg-background/30 hover:text-inherit">
          <Icon aria-hidden className="size-5" />{t(video ? "openVideo" : "openPhoto")}
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent aria-describedby={undefined} className="sm:max-w-3xl">
          <DialogTitle>{t(video ? "video" : "photo")}</DialogTitle>
          <Viewer id={id} attachment={attachment} open={open} />
        </DialogContent>
      )}
    </Dialog>
  );
}
