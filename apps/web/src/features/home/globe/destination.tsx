import { presenceCityKey, type MatchPartner, type PresenceView } from "@ollu/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { countryName } from "@/features/presence/location-name";
import { previewArc } from "./activity";
import styles from "./destination.module.css";
import { projection, type View } from "./view";

type Pair = { pairId: string; partner: MatchPartner };

function destination({ pairId, partner }: Pair, { origin, cities }: PresenceView) {
  const key = partner.city && presenceCityKey({ ...partner, city: partner.city });
  const viewer = origin.precision === "city" ? origin : undefined;
  const shared = !!viewer && presenceCityKey(viewer) === key;
  const point = shared ? viewer : cities.find((city) => presenceCityKey(city) === key);
  return { pairId, partner, shared, viewer, point };
}

export function useDestination(pair: Pair | undefined, presence: PresenceView | null) {
  // Only look up the server-confirmed name in public city aggregates. Presence
  // can arrive a little later than confirmation, or drop the city at its cap.
  // Once located, both endpoints stay fixed for the lifetime of this pair.
  const [result, setResult] = useState<ReturnType<typeof destination>>();
  if (pair?.pairId !== result?.pairId) {
    if (pair && !presence) return;
    const next = pair && presence ? destination(pair, presence) : undefined;
    setResult(next);
    return next;
  }
  if (result?.partner.city && !result.point && presence) {
    const point = destination(result, presence).point;
    if (point) setResult({ ...result, point });
  }
  return result;
}

export function Destination({ result, view, simplified }: {
  result: ReturnType<typeof destination>; view: View; simplified: boolean;
}) {
  const t = useTranslations("home");
  const locale = useLocale();
  const [{ width, height }, resize] = useState({ width: 0, height: 0 });
  const observe = useCallback((layer: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect);
    });
    observer.observe(layer);
    return () => observer.disconnect();
  }, []);
  const { point, partner, shared, viewer } = result;
  const project = projection(view, width, height);
  const city = point && project(point.latitude, point.longitude);
  const from = !shared && viewer && project(viewer.latitude, viewer.longitude, "route");
  const origin = from && project(viewer.latitude, viewer.longitude);
  const below = city && (city.y < 75 || (city.y < height - 75 && from && from.y < city.y));
  const viewerBelow = origin && (origin.y < 50 || (!below && origin.y < height - 50));
  const title = t(shared ? "globe.inYourCity" : "search.matched");
  const country = countryName(partner.country, locale);
  return (
    <div ref={observe} data-simplified={simplified} className="pointer-events-none absolute inset-0 overflow-hidden">
      {from && city && (
        <svg role="img" aria-label={`${title} · ${country}`} className={styles.route}>
          <path d={previewArc(from, city, width, height)} />
        </svg>
      )}
      {origin && (
        <>
          <span role="img" aria-label={t("origins.you")} className={styles.origin}
            style={{ left: origin.x, top: origin.y }} />
          <span aria-hidden className={styles.you} data-below={!!viewerBelow}
            style={{ left: Math.max(32, Math.min(width - 32, origin.x)), top: origin.y }}>
            {t("origins.you")}
          </span>
        </>
      )}
      {city && (
        <>
          <span role="img" aria-label={`${title} · ${partner.city}`} className={styles.marker}
            data-shared={shared} style={{ left: city.x, top: city.y }} />
          <span aria-hidden className={styles.name} data-below={!!below}
            style={{ left: Math.max(108, Math.min(width - 108, city.x)), top: city.y }}>
            {shared ? title : partner.city}
          </span>
        </>
      )}
    </div>
  );
}
