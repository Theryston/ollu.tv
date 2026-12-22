import type { PresenceView } from "@ollu/contracts";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useState, type MouseEvent } from "react";
import { countryName } from "@/features/presence/country-name";
import { globeActivity, previewArc, projectActivity } from "./activity";
import styles from "./activity-overlay.module.css";
import type { View } from "./view";

type Props = { view: View; presence: PresenceView; animated: boolean; simplified: boolean };

export function ActivityOverlay({ view, presence, animated, simplified }: Props) {
  const t = useTranslations("home");
  const locale = useLocale();
  const format = useFormatter();
  const [{ width, height }, resize] = useState({ width: 0, height: 0 });
  const observe = useCallback((overlay: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) resize(entry.contentRect);
    });
    observer.observe(overlay);
    return () => observer.disconnect();
  }, []);
  const [inspecting, inspect] = useState<string>();
  const [turn, advance] = useState(0);
  const activity = useMemo(() => globeActivity(presence), [presence]);
  const { target, entries } = activity;
  const { viewer, points, destinations } = projectActivity(activity, view, width, height, simplified);
  const destination = target
    ? destinations.find((point) => point.country === target)
    : viewer && destinations.length ? destinations[turn % destinations.length] : undefined;
  const path = viewer && destination && previewArc(viewer, destination, width, height);
  const selected = points.find((point) => point.id === inspecting);
  const you = t("origins.you");
  const city = presence.origin.precision === "city" ? presence.origin.city : null;
  const labels = useMemo(() => Object.fromEntries(entries.map(([code, count]) => [
    code, t("globe.activity", { country: countryName(code, locale), count }),
  ])), [entries, locale, t]);

  const below = viewer && viewer.y < height - 46 &&
    (viewer.y < 46 || !destination || viewer.y >= destination.y);
  const destinationBelow = destination && destination.y < height - 46 &&
    (destination.y < 46 || !viewer || destination.y > viewer.y);
  const left = (x: number, margin: number) => Math.max(margin, Math.min(width - margin, x));

  // Pick the nearest point so overlapping tap areas never steal each other's events.
  function pick(event: MouseEvent<HTMLDivElement>, reach: number) {
    const { left, top } = event.currentTarget.getBoundingClientRect();
    let nearest: string | undefined;
    for (const { x, y, id } of points) {
      const distance = Math.hypot(event.clientX - left - x, event.clientY - top - y);
      if (distance < reach) {
        reach = distance;
        nearest = id;
      }
    }
    inspect(nearest);
  }

  return (
    <div
      ref={observe}
      className={styles.overlay}
      data-animated={animated}
      data-simplified={simplified}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" && !event.buttons) pick(event, 12);
      }}
      onPointerDown={() => inspect(undefined)}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") inspect(undefined);
      }}
      onClick={(event) => pick(event, 22)}
    >
      {path && destination && (
        <svg
          role="img"
          aria-label={t("globe.arc", { country: countryName(destination.country, locale) })}
          className={styles.arc}
        >
          <path d={path} />
          <path
            d={path}
            pathLength={100}
            className={styles.travel}
            onAnimationIteration={() => {
              if (!target && destinations.length > 1) advance((turn) => turn + 1);
            }}
          />
        </svg>
      )}
      {points.map((point, index) => (
        <span
          key={point.id}
          role="img"
          aria-hidden={point !== viewer && index >= destinations.length}
          aria-label={point === viewer
            ? `${you} · ${city ? city + ", " : ""}${countryName(point.country, locale)}`
            : labels[point.country]}
          className={point === viewer ? styles.origin : styles.point}
          data-empty={point.count === 0}
          data-highlight={point === destination || point === selected}
          style={{ left: point.x, top: point.y }}
        />
      ))}
      {viewer && !selected && (
        <span
          aria-hidden
          className={styles.label}
          data-below={below}
          style={{ left: left(viewer.x, 78), top: viewer.y }}
        >
          {you} · {city ?? viewer.country}
        </span>
      )}
      {destination && !selected && (
        <span
          aria-hidden
          className={styles.label}
          data-below={destinationBelow}
          style={{ left: left(destination.x, 52), top: destination.y }}
          data-empty={destination.count === 0}
        >
          {destination.country} · {format.number(destination.count)}
        </span>
      )}
      {selected && (
        <span
          role="tooltip"
          className={styles.label}
          data-empty={selected.count === 0}
          data-below={selected.y < 64}
          style={{ left: left(selected.x, selected === viewer ? 32 : 108), top: selected.y }}
        >
          {selected === viewer ? you : labels[selected.country]}
        </span>
      )}
    </div>
  );
}
