import { useCallback } from "react";

type MediaProps = {
  file: Blob;
  alt: string;
  className: string;
  onLoad?: (seconds?: number) => void;
  onError?: () => void;
};

export function useMediaSource(file: Blob) {
  return useCallback((node: HTMLImageElement | HTMLVideoElement | null) => {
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
}

export function AttachmentMedia({ file, alt, onLoad, ...props }: MediaProps) {
  const attach = useMediaSource(file);
  if (file.type.startsWith("video/")) {
    return <video ref={attach} aria-label={alt} controls playsInline disablePictureInPicture
      controlsList="nodownload noremoteplayback" onLoadedData={(event) => onLoad?.(event.currentTarget.duration)} {...props} />;
  }
  // eslint-disable-next-line @next/next/no-img-element -- Temporary private blobs must stay in this tab.
  return <img ref={attach} draggable={false} alt={alt} onLoad={() => onLoad?.()} {...props} />;
}
