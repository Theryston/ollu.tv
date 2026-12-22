import { useTranslations } from "next-intl";
import type { CountryRoom } from "@ollu/contracts";
import styles from "./match-preview.module.css";

function Globe() {
  return (
    <svg
      viewBox="-101 -101 202 202"
      fill="none"
      stroke="currentColor"
      strokeWidth="0.55"
      className={`${styles.globe} absolute top-[51%] left-[52%] h-[83%] w-[59%] -translate-1/2 text-selected-border/65 dark:text-primary/40`}
    >
      <g transform="rotate(-14)">
        {[100, 78, 51, 22].map((radius) => (
          <ellipse key={radius} rx={radius} ry="100" />
        ))}
        {[-72, -43, 0, 43, 72].map((latitude) => {
          const radius = Math.sqrt(100 ** 2 - latitude ** 2);
          return <ellipse key={latitude} cy={latitude} rx={radius} ry={radius * 0.18} />;
        })}
      </g>
    </svg>
  );
}

export function MatchPreview({ room, mode }: { room: CountryRoom; mode: string }) {
  const t = useTranslations("home");

  return (
    <figure
      aria-hidden="true"
      className={`${styles.preview} relative isolate min-h-[216px] overflow-hidden border-divider font-mono text-[11px] max-[761px]:border-t min-[761px]:min-h-[335px] min-[761px]:border-l`}
    >
      <figcaption className="absolute top-3.5 left-4 text-[10px] tracking-[.08em] text-muted-foreground uppercase">
        {t("preview")}
      </figcaption>
      <Globe />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
        <path
          d="M 24 64 C 37 64, 60 18, 78 32"
          vectorEffect="non-scaling-stroke"
          stroke="currentColor"
          strokeWidth="1.3"
          fill="none"
          className="text-primary"
        />
      </svg>
      <span className={`${styles.point} top-[64%] left-[24%]`}>
        <span className={`${styles.endpoint} right-3`}>{t("you")}</span>
      </span>
      <span className={`${styles.point} top-[32%] left-[78%]`}>
        <span className={`${styles.endpoint} left-3`}>{t("match")}</span>
      </span>
      <div className="absolute right-4 bottom-3.5 flex gap-2 text-[10px]">
        <span className="text-muted-foreground">{t("selection")}</span>
        <span className="text-primary">
          / {room} · {mode}
        </span>
      </div>
    </figure>
  );
}
