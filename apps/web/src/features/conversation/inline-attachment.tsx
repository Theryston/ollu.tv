import { Skeleton } from "@/components/ui/skeleton";
import type { ChatAttachment } from "@ollu/contracts";
import { useQuery } from "@tanstack/react-query";
import { ImageIcon, VideoIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { AttachmentMedia } from "./attachment-media";
import { AttachmentVideo } from "./attachment-video";
import type { OpenMedia } from "./attachments";

type InlineProps = {
  id: string;
  attachment: ChatAttachment;
  open?: OpenMedia;
};

function InlineFile({ id, attachment, open, onExpandedChange }: Required<InlineProps> & {
  onExpandedChange: (expanded: boolean) => void;
}) {
  const t = useTranslations("conversation");
  const video = attachment.type.startsWith("video/");
  const [invalid, setInvalid] = useState(false);
  const file = useQuery({
    queryKey: ["inline-attachment", id],
    // Message IDs are globally unique. Release the blob as soon as the row
    // leaves the scroll window, the chat closes or this tab loses control.
    queryFn: async ({ signal }) => (await open(id, attachment, signal)).file,
    gcTime: 0, staleTime: Infinity, retry: false, networkMode: "always",
  });

  if (invalid || file.isError) return (
    <div role="alert" className="grid min-h-24 place-content-center justify-items-center gap-1 p-2 text-center text-sm">
      {t(video ? "videoFailed" : "photoFailed")}
      <Button variant="outline" className="min-h-11 text-foreground" onClick={() => {
        setInvalid(false);
        void file.refetch();
      }}>{t("retryAttachment")}</Button>
    </div>
  );
  if (file.isFetching || !file.data) return (
    <Skeleton className="aspect-video min-h-24 w-full" label={t(video ? "loadingVideo" : "loadingPhoto")} />
  );
  if (video) return <AttachmentVideo file={file.data} onExpandedChange={onExpandedChange}
    onError={() => setInvalid(true)} className="max-h-[clamp(6rem,58cqh,22rem)]" />;
  return <AttachmentMedia file={file.data} alt={t("photo")} onError={() => setInvalid(true)}
    className="block max-h-[clamp(9rem,68cqh,25rem)] w-full rounded-[10px] bg-black/10 object-contain" />;
}

export function InlineAttachment({ id, attachment, open }: InlineProps) {
  const container = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const Icon = attachment.type.startsWith("video/") ? VideoIcon : ImageIcon;

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      if (!entry.isIntersecting) node.style.minHeight = node.offsetHeight + "px";
      else node.style.removeProperty("min-height");
      setNear(entry.isIntersecting);
    }, { root: node.closest("[data-chat-history]"), rootMargin: "300px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={container} className="mb-1 grid w-[min(19rem,78cqw)] max-w-full grid-cols-1 overflow-hidden rounded-[10px] bg-black/5">
      {/* New messages can push the original bubble offscreen during playback. */}
      {(near || expanded) && open ? <InlineFile id={id} attachment={attachment} open={open} onExpandedChange={setExpanded} /> :
        <Icon aria-hidden className="my-8 size-8 place-self-center opacity-60" />}
    </div>
  );
}
