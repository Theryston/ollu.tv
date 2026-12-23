import { AudioLines, MapPin, VideoOff } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Interleaved orbits give the voice placeholder its shape without sampling audio.
function VoiceOrb() {
  return (
    <div aria-hidden className="absolute top-[46%] left-1/2 grid aspect-square w-[min(420px,65cqmin)] -translate-1/2 place-items-center rounded-full bg-radial from-emerald-950 via-lime-300/15 to-transparent to-65% text-[#c8f983]">
      <svg className="absolute size-full drop-shadow-[0_0_10px_#c8f98350] motion-safe:animate-[spin_28s_linear_infinite]"
        viewBox="0 0 320 320" fill="none" stroke="currentColor">
        {Array.from({ length: 45 }, (_, i) => (
          <ellipse key={i} cx="160" cy="160" rx={109 + i * .45} ry={65 + i * .75}
            transform={`rotate(${i * 4} 160 160)`} strokeOpacity={.22 + i * .011} />
        ))}
      </svg>
      <AudioLines size="22%" strokeWidth={1.5} className="motion-safe:animate-pulse" />
    </div>
  );
}

function VideoFrame({ remote, self }: { remote: ReactNode; self: ReactNode }) {
  const t = useTranslations("home.origins");
  return (
    <>
      {remote}
      <div data-enter className="absolute right-(--gap) bottom-(--gap) grid aspect-4/3 w-[clamp(min(30cqw,90px),min(34cqw,33cqh),220px)] place-items-center overflow-hidden rounded-lg border border-white/60 bg-[#101716] shadow-lg lg:rounded-xl lg:border-2">
        {self}
        <span className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-sm lg:bottom-2 lg:left-2 lg:rounded-md lg:px-2 lg:py-1 lg:text-xs">
          {t("you")}
        </span>
      </div>
    </>
  );
}

type StageProps = {
  mode: "voice" | "video";
  place: string;
  samples: boolean;
};

export function CallStage({ mode, place, samples }: StageProps) {
  const t = useTranslations("conversation");

  return (
    <div data-call-stage className="relative z-10 isolate grid min-h-0 min-w-0 place-items-center overflow-hidden rounded-xl bg-radial-[at_50%_46%] from-[#3b583f] via-[#17332d] to-[#101716] text-white [container-type:size]">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(circle,#d8ffcb50_0.8px,transparent_1px)] bg-size-[18px_18px] mask-radial-from-15% mask-radial-to-75%" />
      {mode === "video" ? (
        <VideoFrame
          remote={samples ? (
            <>
              <Image src="/preview/partner.webp" alt={t("partnerImage")} fill unoptimized loading="eager"
                className="mx-auto max-w-[225cqh] object-cover object-[50%_40%]" />
              <div aria-hidden className="absolute inset-0 bg-linear-to-t from-black/55 to-transparent to-35%" />
            </>
          ) : (
            <div className="grid justify-items-center gap-3 text-[15px] font-medium">
              <VideoOff aria-hidden size={40} />{t("videoOff")}
            </div>
          )}
          self={samples
            ? <Image src="/preview/self.webp" alt={t("selfImage")} fill unoptimized loading="eager" className="object-cover" />
            : <VideoOff aria-hidden size={24} />}
        />
      ) : <VoiceOrb />}
      <div data-enter className="absolute top-(--gap) left-(--gap) flex items-center gap-1.5 rounded-md bg-black/60 px-2 py-1.5 text-xs font-medium tabular-nums backdrop-blur-md lg:gap-2 lg:px-3 lg:text-sm">
        <AudioLines aria-hidden size={17} className="text-[#c8f983]" />
        {samples ? "02:18" : "00:00"}
      </div>
      <div data-enter className={cn("absolute flex items-center gap-1.5 font-semibold tracking-tight text-shadow-md",
        mode === "video"
          ? "bottom-(--gap) left-(--gap) max-w-[54%] text-sm lg:text-[17px]"
          : "top-[calc(46cqh+min(35cqmin,216px))] left-1/2 max-w-[88%] -translate-1/2 text-[clamp(16px,4cqmin,24px)]")}>
        <MapPin aria-hidden className="size-4 shrink-0 lg:size-[18px]" />
        <span className="truncate" title={place}>{place}</span>
      </div>
    </div>
  );
}
