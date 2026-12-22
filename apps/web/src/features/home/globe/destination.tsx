import { presenceCityKey, type MatchPartner, type PresenceView } from "@ollu/contracts";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import styles from "./destination.module.css";
import { projection, type View } from "./view";

type Pair = { pairId: string; partner: MatchPartner };

function destination({ pairId, partner }: Pair, { origin }: PresenceView) {
  const shared = partner.city && origin.precision === "city" &&
    presenceCityKey(origin) === presenceCityKey({ ...partner, city: partner.city });
  return { pairId, partner, point: shared ? origin : undefined };
}

export function useDestination(pair: Pair | undefined, presence: PresenceView | null) {
  const [result, setResult] = useState<ReturnType<typeof destination>>();
  if (pair?.pairId !== result?.pairId && (!pair || presence)) {
    const next = pair && presence ? destination(pair, presence) : undefined;
    setResult(next);
    return next;
  }
  return result;
}

export function Destination({ result, view }: { result: ReturnType<typeof destination>; view: View }) {
  const t = useTranslations("home.globe");
  const [{ width, height }, resize] = useState({ width: 0, height: 0 });
  const observe = useCallback((layer: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect);
    });
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);
  const { point, partner } = result;
  const city = point && point.precision === "city" && projection(view, width, height)(point.latitude, point.longitude);
  return (
    <div ref={observe} className="pointer-events-none absolute inset-0 overflow-hidden">
      {city && (
        <span role="img" aria-label={`${t("inYourCity")} · ${partner.city}`}
          className={styles.marker} style={{ left: city.x, top: city.y }}>
          <span className={styles.name}>{t("inYourCity")}</span>
        </span>
      )}
    </div>
  );
}
