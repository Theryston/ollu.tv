import { presenceCityKey, type MatchPartner, type PresenceView } from "@ollu/contracts";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { countryName } from "@/features/presence/location-name";
import { countryPlace, previewArc } from "./activity";
import styles from "./destination.module.css";
import { projection, type View } from "./view";

type Pair = { pairId: string; partner: MatchPartner };

export function destination(pair: Pair | undefined, presence: PresenceView | null) {
  const route = presence?.route;
  if (!pair || !route) return;
  const { partner } = pair;
  const key = partner.city && presenceCityKey({ ...partner, city: partner.city });
  const { origin, destination: point } = route;
  if (!point || presenceCityKey(point) !== key) return;
  const shared = "city" in origin && presenceCityKey(origin) === key;
  const viewer = "city" in origin ? origin : countryPlace(origin.country, 1);
  return { partner, shared, viewer, point };
}

export function Destination({ result, view, simplified }: {
  result: NonNullable<ReturnType<typeof destination>>; view: View; simplified: boolean;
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
