import type { ChatAttachment } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { OpenPhoto } from "./attachments";

type PhotoProps = {
  file: Blob;
  alt: string;
  className: string;
  onLoad?: () => void;
  onError?: () => void;
};

export function Photo({ file, alt, ...props }: PhotoProps) {
  const attach = useCallback((node: HTMLImageElement | null) => {
    if (!node) return;
    const url = URL.createObjectURL(file);
    node.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element -- Temporary private blobs must stay in this tab.
  return <img ref={attach} alt={alt} {...props} />;
}

type ViewerProps = { id: string; attachment: ChatAttachment; open: OpenPhoto };

function Viewer({ id, attachment, open }: ViewerProps) {
  const t = useTranslations("conversation");
  const photo = useQuery({
    queryKey: ["attachment", id],
    queryFn: ({ signal }) => open(id, attachment, signal),
    gcTime: 0, retry: false, staleTime: Infinity, networkMode: "always",
  });
  if (photo.isPending) return <p role="status">{t("loadingPhoto")}</p>;
  if (photo.isError) return (
    <div role="alert" className="grid justify-items-start gap-3">
      {t("photoFailed")}
      <Button onClick={() => void photo.refetch()}>{t("retryPhoto")}</Button>
    </div>
  );
  return <Photo file={photo.data} alt={t("photo")} className="max-h-[72dvh] w-full rounded-lg object-contain" />;
}

export function AttachmentViewer({ id, attachment, open }: Omit<ViewerProps, "open"> & { open?: OpenPhoto }) {
  const t = useTranslations("conversation");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="ghost" disabled={!open}
          className="mb-1 flex min-h-11 w-full justify-start bg-background/20 text-inherit hover:bg-background/30 hover:text-inherit">
          <ImageIcon aria-hidden className="size-5" />{t("openPhoto")}
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent aria-describedby={undefined} className="sm:max-w-3xl">
          <DialogTitle>{t("photo")}</DialogTitle>
          <Viewer id={id} attachment={attachment} open={open} />
        </DialogContent>
      )}
    </Dialog>
  );
}
