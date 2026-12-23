import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { Paperclip, Play } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { AttachmentMedia } from "@/features/conversation/attachment-media";
import { AttachmentVideo } from "@/features/conversation/attachment-video";
import { media } from "./directory-queries";

function AudioRecording({ file, label, onError }: { file: Blob; label: string; onError: () => void }) {
  const attach = useCallback((node: HTMLAudioElement | null) => {
    if (!node) return;
    const url = URL.createObjectURL(file);
    node.src = url;
    return () => {
      node.pause();
      node.removeAttribute("src");
      URL.revokeObjectURL(url);
    };
  }, [file]);
  return <audio aria-label={label} className="w-full" controls onError={onError} ref={attach} />;
}

export function Media({ conversation, id, kind, label, audio = false }: {
  conversation: string; id: string; kind: "attachments" | "recordings"; label: string; audio?: boolean;
}) {
  const t = useTranslations("admin");
  const [failed, fail] = useState(false);
  const query = useQuery({ ...media(conversation, kind, id), enabled: false });
  const Icon = kind === "attachments" ? Paperclip : Play;
  if (query.isFetching) return <Skeleton label={t("pending")} className={audio ? "h-14 w-full rounded-full" : "aspect-video w-full"} />;
  if (!query.data || failed) return (
    <div>
      {(query.error || failed) && <p role="alert" className="text-sm text-destructive">{t("mediaFailure")}</p>}
      <Button variant="outline" className="h-11" disabled={query.isFetching} onClick={() => {
        void query.refetch().then((response) => fail(response.isError));
      }}><Icon aria-hidden />{label}</Button>
    </div>
  );
  const file = query.data;
  if (audio) return <AudioRecording file={file} label={label} onError={() => fail(true)} />;
  if (kind === "recordings" || file.type.startsWith("video/")) {
    return <AttachmentVideo file={file} className="max-h-[55vh]" onError={() => fail(true)} />;
  }
  return <AttachmentMedia file={file} alt={label} className="max-h-[55vh] rounded-lg object-contain" onError={() => fail(true)} />;
}
