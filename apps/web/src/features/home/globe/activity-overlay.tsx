import type { CountryRoom, PresenceView } from "@ollu/contracts";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useState, type MouseEvent } from "react";
import { countryName } from "@/features/presence/location-name";
import { globeActivity, previewArc, projectActivity } from "./activity";
import styles from "./activity-overlay.module.css";
import { countryAt } from "./texture";
import type { View } from "./view";

type Props = {
  view: View;
  presence: PresenceView;
  animated: boolean;
  simplified: boolean;
  available: readonly CountryRoom[];
  onSelect: ((country: CountryRoom) => void) | undefined;
  activity: ReturnType<typeof globeActivity>;
  searching: boolean;
  destinationId: string | undefined;
  setDestinationId: (id: string) => void;
};

export function ActivityOverlay({
  view, presence, animated, simplified, available, onSelect, activity, searching, destinationId, setDestinationId,
}: Props) {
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
  const [hovered, hover] = useState<CountryRoom>();
  const { target, entries } = activity;
  const { viewer, points, destinations, routeStart } = projectActivity(activity, view, width, height, simplified);
  // Live counts can reorder the list mid-flight. Follow the city until the
  // pulse finishes, unless it leaves the room or goes out of view.
  const index = Math.max(0, destinations.findIndex((point) => point.id === destinationId));
  const destination = routeStart && destinations[index];
  const cycling = destinations.length > 1;
  const path = routeStart && destination && previewArc(routeStart, destination, width, height);
  const selected = points.find((point) => point.id === inspecting);
  const you = t("origins.you");
  const labels = useMemo(() => Object.fromEntries(entries.map(({ id, city, country, count }) => {
    const name = countryName(country, locale);
    return [id, t("globe.activity", { country: city ? `${city}, ${name}` : name, count })];
  })), [entries, locale, t]);

  const total = presence.countries[target] ?? 0;
  const showTotal = activity.viewer && activity.viewer.country !== target && total !== destination?.count;
  const margin = showTotal ? 64 : 46;
  // In the inline view, place labels clear of the header and navigation
  // without changing where their points project onto the Earth.
  const header = searching ? 0 : 46;
  const footer = searching ? 0 : 56;
  const below = viewer && (viewer.y < header + 46 || (viewer.y >= height / 2 && viewer.y < height - footer - 46));
  const destinationBelow = destination && destination.y < height - footer - margin &&
    (destination.y < header + margin || !viewer || destination.y > viewer.y);
  const stacked = viewer && destination && below === destinationBelow &&
    Math.abs(viewer.y - destination.y) < margin && Math.abs(viewer.x - destination.x) < 150;
  const left = (x: number, margin: number) => Math.max(margin, Math.min(width - margin, x));

  // Pick the nearest point so overlapping tap areas never steal each other's events.
  function pick(event: MouseEvent<HTMLDivElement>, activate = false) {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!width || !height || !bounds.width || !bounds.height) return;
    // The expansion scales the surface. Resolve both land and markers in
    // the unscaled coordinate system used by the projection.
    const x = (event.clientX - bounds.left) * width / bounds.width;
    const y = (event.clientY - bounds.top) * height / bounds.height;
    const land = countryAt(view, width, height, x, y);
    let reach = activate ? 22 : 12;
    let nearest: typeof points[number] | undefined;
    for (const point of points) {
      const distance = Math.hypot(x - point.x, y - point.y);
      if (distance > 6 && land && land !== point.country) continue;
      if (distance < reach) {
        reach = distance;
        nearest = point;
      }
    }
    const country = available.find((code) => code === (nearest?.country ?? land));
    const selectable = onSelect && country && country !== target && nearest?.id !== "you" ? country : undefined;
    inspect(nearest?.id);
    hover(activate ? undefined : selectable);
    if (activate && selectable) onSelect?.(selectable);
  }

  function clearHover() {
    inspect(undefined);
    hover(undefined);
  }

  const candidate = onSelect && hovered && available.includes(hovered) && hovered !== target ? hovered : undefined;
  return (
    <div
      ref={observe}
      className={styles.overlay}
      data-animated={animated}
      data-searching={searching}
      data-simplified={simplified}
      data-selectable={Boolean(candidate)}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" && !event.buttons) pick(event);
      }}
      onPointerDown={clearHover}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") clearHover();
      }}
      onClick={(event) => pick(event, true)}
    >
      {candidate && !selected && (
        <span className={styles.countryHint}>{countryName(candidate, locale)}</span>
      )}
      {path && destination && (
        <svg
          key={`arc-${destination.id}-${cycling}-${searching}`}
          role="img"
          aria-label={t("globe.arc", { country: countryName(destination.country, locale) })}
          className={styles.arc}
          data-cycling={cycling}
        >
          <path d={path} pathLength={100} className={styles.route} />
          {searching && animated && (
            <>
              <path d={path} pathLength={100} className={`${styles.travel} ${styles.trail}`} />
              <path d={path} pathLength={100} className={`${styles.travel} ${styles.tail}`} />
            </>
          )}
          <path
            d={path}
            pathLength={100}
            className={styles.travel}
            onAnimationStart={() => setDestinationId(destination.id)}
            onAnimationIteration={() => {
              if (animated && cycling) setDestinationId(destinations[(index + 1) % destinations.length]!.id);
            }}
          />
        </svg>
      )}
      {points.map((point) => (
        <span
          key={point.id}
          role="img"
          aria-label={point === viewer
            ? `${you} · ${point.city ? point.city + ", " : ""}${countryName(point.country, locale)}`
            : labels[point.id]}
          className={point === viewer ? styles.origin : styles.point}
          data-viewer={point === viewer ? "" : undefined}
          data-highlight={point === destination || point === selected}
          style={{ left: point.x, top: point.y }}
        />
      ))}
      {viewer && !selected && (
        <span
          aria-hidden
          className={styles.label}
          data-below={below}
          style={{ left: left(viewer.x, 94), top: viewer.y }}
        >
          {you} · {viewer.city ?? viewer.country}
        </span>
      )}
      {destination && !selected && (
        <span
          key={`label-${destination.id}`}
          aria-hidden
          className={`${styles.label} ${styles.destination}`}
          data-below={destinationBelow}
          data-stacked={stacked}
          style={{ left: left(destination.x, 94), top: stacked ? viewer.y : destination.y }}
        >
          <span className={styles.readout}>
            <span>{destination.city}</span> · {format.number(destination.count)}
          </span>
          {showTotal && <span className={styles.total}>{target} · {format.number(total)}</span>}
        </span>
      )}
      {!destination && showTotal && !selected && (
        <span className={styles.countryCount}>{target} · {format.number(total)}</span>
      )}
      {selected && (
        <span
          role="tooltip"
          className={styles.label}
          data-below={selected.y < header + 64}
          style={{ left: left(selected.x, selected === viewer ? 32 : 108), top: selected.y }}
        >
          {selected === viewer ? you : labels[selected.id]}
        </span>
      )}
    </div>
  );
}
