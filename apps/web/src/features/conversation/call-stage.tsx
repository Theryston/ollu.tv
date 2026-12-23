import { AudioLines, LoaderCircle, MapPin, VideoOff } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { CallView } from "./call-session";
import { cn } from "@/lib/utils";
import { SelfView } from "./self-view";

function VoiceOrb({ audio, paused }: { audio?: MediaStreamTrack; paused: boolean }) {
  const t = useTranslations("conversation");
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!audio || !window.AudioContext) return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(new MediaStream([audio])).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const power = samples.reduce((total, sample) => total + sample * sample, 0) / samples.length;
      setLevel(Math.min(1, Math.sqrt(power) * 8));
    }, 90);
    return () => {
      clearInterval(timer);
      void context.close();
    };
  }, [audio]);

  const speaking = !!audio && level > 0.08;
  return (
    <div role={audio ? "img" : undefined} aria-hidden={!audio} aria-label={audio ? t(speaking ? "speaking" : "silent") : undefined} className="absolute top-[46%] left-1/2 grid aspect-square w-[min(420px,65cqmin)] -translate-1/2 place-items-center rounded-full bg-radial from-emerald-950 via-lime-300/15 to-transparent to-65% text-[#c8f983]">
      <svg className="absolute size-full drop-shadow-[0_0_10px_#c8f98350] motion-safe:transition-[scale,opacity] motion-reduce:scale-none!"
        style={{ scale: speaking ? 1 + level * .13 : 1, opacity: speaking || !audio ? 1 : .55 }}
        viewBox="0 0 320 320" fill="none" stroke="currentColor">
        {Array.from({ length: 45 }, (_, i) => (
          <ellipse key={i} cx="160" cy="160" rx={109 + i * .45} ry={65 + i * .75}
            transform={`rotate(${i * 4} 160 160)`} strokeOpacity={.22 + i * .011} />
        ))}
      </svg>
      {!paused && <AudioLines size="22%" strokeWidth={1.5} className={speaking ? "text-white" : undefined} />}
    </div>
  );
}

function LiveVideo({ track, self = false }: { track: MediaStreamTrack; self?: boolean }) {
  const t = useTranslations("conversation");
  const element = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const player = element.current!;
    player.srcObject = new MediaStream([track]);
    return () => { player.srcObject = null; };
  }, [track]);
  const mirror = self && track.getSettings().facingMode !== "environment";
  return (
    <video ref={element} autoPlay muted playsInline disablePictureInPicture
      aria-label={t(self ? "selfVideo" : "partnerVideo")}
      className={cn("pointer-events-none absolute inset-0 size-full object-cover", mirror && "-scale-x-100")} />
  );
}

function VideoFrame({ remote, self }: { remote: ReactNode; self: ReactNode }) {
  return (
    <>
      {remote}
      <SelfView>{self}</SelfView>
    </>
  );
}

type StageProps = {
  mode: "voice" | "video";
  place: string;
  samples: boolean;
  reconnecting: boolean;
  call?: CallView;
};

export function CallStage({ mode, place, samples, call, reconnecting }: StageProps) {
  const t = useTranslations("conversation");
  const waitingForCamera = !call?.remoteCameraState || call.remoteCameraState === "live" ||
    (call.remoteCameraState === "pending" && call.phase !== "recording");
  const connecting = call && !call.retry && (mode === "video"
    ? !call.remoteVideo && waitingForCamera
    : call.phase !== "recording");
  const seconds = Math.floor((call?.elapsedMs ?? 0) / 1_000);
  const duration = call?.elapsedMs === undefined ? "--:--"
    : [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, "0")).join(":");

  return (
    <div data-call-stage data-call-state={call?.phase === "recording" ? "active" : call?.phase}
      className="relative z-10 isolate grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-xl bg-radial-[at_50%_46%] from-[#3b583f] via-[#17332d] to-[#101716] text-white [container-type:size]">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle,#d8ffcb50_0.8px,transparent_1px)] bg-size-[18px_18px] mask-radial-from-15% mask-radial-to-75%" />
      {mode === "video" ? (
        <VideoFrame
          remote={samples ? (
            <>
              <Image src="/preview/partner.webp" alt={t("partnerImage")} fill unoptimized loading="eager"
                className="mx-auto max-w-[225cqh] object-cover object-[50%_40%]" />
              <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/55 to-transparent to-35%" />
            </>
          ) : call?.remoteVideo ? (
            <>
              <LiveVideo track={call.remoteVideo} />
              <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/55 to-transparent to-35%" />
            </>
          ) : call?.retry || connecting ? null : (
            <div className="grid justify-items-center gap-3 text-[15px] font-medium">
              <VideoOff aria-hidden size={40} />
              <span role="status">{t(call?.remoteCameraState === "unavailable" ? "remoteCameraUnavailable"
                : call?.remoteCameraState === "pending" ? "remoteCameraPending" : "videoOff")}</span>
            </div>
          )}
          self={samples
            ? <Image src="/preview/self.webp" alt={t("selfImage")} fill unoptimized loading="eager" draggable={false} className="pointer-events-none object-cover" />
            : call?.localVideo
              ? <LiveVideo track={call.localVideo} self />
              : <VideoOff aria-hidden size={24} />}
        />
      ) : <VoiceOrb audio={call?.remoteAudio} paused={!!call?.retry || !!connecting} />}
      {connecting && (
        <div className="absolute top-[46%] grid -translate-y-1/2 justify-items-center gap-2 text-sm font-medium">
          <LoaderCircle aria-hidden className="size-6 text-[#c8f983] motion-safe:animate-spin" />
          {!reconnecting && <span role="status" className="[@container(height<240px)]:sr-only">{t("connectingCall")}</span>}
        </div>
      )}
      <div data-enter className="absolute top-(--gap) left-(--gap) flex max-w-[56%] items-center gap-1.5 rounded-md bg-black/60 px-2 py-1.5 @max-[300px]:gap-1 @max-[300px]:px-1 text-xs font-medium tabular-nums backdrop-blur-md peer-data-[side=left]:right-(--gap) peer-data-[side=left]:left-auto lg:gap-2 lg:px-3 lg:text-sm">
        <AudioLines aria-hidden size={17} className="shrink-0 text-[#c8f983] @max-[300px]:hidden" />
        <span role="timer">{samples ? "02:18" : duration}</span>
      </div>
      {call?.retry && (
        <Button className="absolute top-[46%] h-11 -translate-y-1/2" onClick={call.retry}>{t("retryCall")}</Button>
      )}
      {(call?.resumeSound || call?.resumeMicrophone) && (
        <Button className="absolute bottom-(--gap) z-10 h-11" onClick={() => {
          call.resumeMicrophone?.();
          call.resumeSound?.();
        }}>{t(call.resumeMicrophone ? "resumeAudio" : "resumeSound")}</Button>
      )}
      <div data-enter className={cn("absolute flex items-center gap-1.5 font-semibold tracking-tight text-shadow-md",
        mode === "video"
          ? "bottom-(--gap) left-(--gap) max-w-[54%] text-sm peer-data-[side=left]:right-(--gap) peer-data-[side=left]:left-auto lg:text-[17px]"
          : "top-[calc(46cqh+min(35cqmin,216px))] left-1/2 max-w-[88%] -translate-1/2 text-[clamp(16px,4cqmin,24px)]")}>
        <MapPin aria-hidden className="size-4 shrink-0 lg:size-[18px]" />
        <span className="truncate" title={place}>{place}</span>
      </div>
    </div>
  );
}
