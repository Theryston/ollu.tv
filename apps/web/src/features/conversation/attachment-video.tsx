import { Maximize, Minimize, Play, Volume2, VolumeX } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useMediaSource } from "./attachment-media";
import { useVideoFullscreen } from "./use-video-fullscreen";

type VideoProps = {
  file: Blob;
  className: string;
  confirming?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onLoad?: () => void;
  onError: () => void;
};

function time(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

// Expand the entire player so native video menus never expose the protected blob.
export function AttachmentVideo({ file, className, confirming, onExpandedChange, onLoad, onError }: VideoProps) {
  const t = useTranslations("conversation");
  const { container, button, height, expanded, toggle: toggleFullscreen } = useVideoFullscreen(onExpandedChange);
  const player = useRef<HTMLVideoElement>(null);
  const attach = useMediaSource(file);
  const bind = useCallback((node: HTMLVideoElement | null) => {
    player.current = node;
    return attach(node);
  }, [attach]);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  useEffect(() => {
    if (confirming) player.current?.pause();
  }, [confirming]);

  function toggle() {
    const video = player.current;
    if (!video) return;
    if (video.paused) void video.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === "NotSupportedError") onError();
    });
    else video.pause();
  }

  const Volume = muted ? VolumeX : Volume2;
  const Size = expanded ? Minimize : Maximize;
  const label = t(expanded ? "exitFullscreen" : "enterFullscreen");
  return (
    <div style={{ height }}>
      <div ref={container} data-video-expanded={expanded || undefined}
        className={cn("bg-black text-white", expanded
          ? "fixed inset-0 m-0 grid h-dvh w-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden overscroll-none border-0 p-0 pb-[env(safe-area-inset-bottom)]"
          : "rounded-lg")}>
        <div className="relative min-h-0">
          <video ref={bind} aria-label={t("video")}
            className={cn("pointer-events-none w-full object-contain", expanded ? "h-full" : className)}
            playsInline preload="auto" draggable={false} disablePictureInPicture disableRemotePlayback controlsList="nodownload nofullscreen noremoteplayback"
            onLoadedData={onLoad} onError={onError}
            onDurationChange={event => {
              const seconds = event.currentTarget.duration;
              if (Number.isFinite(seconds)) setDuration(seconds);
            }}
            onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
            onTimeUpdate={event => setPosition(event.currentTarget.currentTime)} />
          <button aria-label={t(playing ? "pauseVideo" : "playVideo")} type="button" onClick={toggle}
            className="absolute inset-0 grid cursor-pointer place-items-center rounded-lg outline-offset-[-3px] focus-visible:outline-2 focus-visible:outline-white">
            {!playing && <span className="grid size-14 place-items-center rounded-full bg-black/60">
              <Play aria-hidden className="ml-1 size-6 fill-current" />
            </span>}
          </button>
        </div>
        <div className={cn("flex items-center pr-0.5 pl-2", expanded && "pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-1 sm:gap-2")}>
          <input type="range" aria-label={t("videoPosition")} value={position} min={0} max={duration || position} step="0.1"
            aria-valuetext={time(position)} className="h-11 min-w-0 flex-1 cursor-pointer accent-primary"
            onChange={event => {
              if (player.current) player.current.currentTime = event.currentTarget.valueAsNumber;
            }} />
          <span className="ml-1.5 text-xs whitespace-nowrap tabular-nums">{time(position)} / {time(duration)}</span>
          <Button variant="ghost" size="icon" className="size-11 hover:bg-white/15 hover:text-white" aria-label={t(muted ? "unmuteVideo" : "muteVideo")}
            onClick={() => {
              if (player.current) player.current.muted = !muted;
              setMuted(!muted);
            }}>
            <Volume aria-hidden className="size-5" />
          </Button>
          <Button ref={button} type="button" variant="ghost" size="icon"
            className="size-11 hover:bg-white/15 hover:text-white"
            aria-label={label} title={label} onClick={toggleFullscreen}>
            <Size aria-hidden className="size-[18px]" />
          </Button>
        </div>
      </div>
    </div>
  );
}
