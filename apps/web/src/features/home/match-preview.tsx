"use client";

import type { CountryRoom, MatchView } from "@ollu/contracts";
import { LocateFixed, Minus, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Component, type CSSProperties, type ReactNode, Suspense, useCallback, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { countryName } from "@/features/presence/location-name";
import { ActivityOverlay } from "./globe/activity-overlay";
import { CanvasMap } from "./globe/canvas-map";
import { useGlobeView } from "./globe/view";
import styles from "./match-preview.module.css";
import { PresenceStatus } from "./presence-status";
import type { Presence } from "./use-presence";
import { useSearchExpansion } from "./use-search-expansion";

const Earth = dynamic(() => import("./globe/earth"), { ssr: false });

class RendererBoundary extends Component<{ children: ReactNode; onFailure: () => void }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onFailure();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

type PreviewProps = {
  room: CountryRoom;
  mode: string;
  presence: Presence;
  available: readonly CountryRoom[];
  onSelect: (country: CountryRoom) => void;
  searchState?: MatchView["status"] | "starting";
  controls?: ReactNode;
};

export function MatchPreview({
  room, mode, presence, available, onSelect, searchState = "idle", controls,
}: PreviewProps) {
  const t = useTranslations("home.globe");
  const locale = useLocale();
  const [renderer, setRenderer] = useState<"globe" | "map" | "unavailable">("globe");
  const [simplified, setSimplified] = useState(false);
  const simplify = useCallback(() => setSimplified(true), []);
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  const showMap = useCallback(() => {
    setReady(false);
    setRenderer("map");
  }, []);
  const unavailable = useCallback(() => setRenderer("unavailable"), []);
  const { view, reset, zoom, canZoomIn, canZoomOut, observe, interactions, animated, visible } =
    useGlobeView(room, presence.view?.origin);
  const expanded = searchState !== "idle";
  const panel = useSearchExpansion(expanded, searchState === "matched" || searchState === "departed", observe);
  const position = useId();
  const help = useId();
  const { latitude, longitude } = view;
  const coordinates = [
    Math.abs(Math.round(latitude)) + "°" + (latitude < 0 ? "S" : "N"),
    Math.abs(Math.round(longitude)) + "°" + t(longitude < 0 ? "west" : "east"),
    "· " + Math.round(view.zoom * 100) + "%",
  ].join(" ");
  return (
    <figure
      ref={panel}
      className={`${styles.preview} relative isolate overflow-hidden border-divider max-[761px]:border-t min-[761px]:border-l`}
    >
      <figcaption className={styles.caption}>
        <PresenceStatus {...presence} />
        <span className="shrink-0 font-mono text-xs font-semibold text-primary">{room} · {mode}</span>
      </figcaption>
      {expanded && <span aria-hidden className={styles.backdrop} data-backdrop />}
      {renderer === "unavailable" ? (
        <p className={styles.notice}>{t("unavailable")}</p>
      ) : (
        <>
          <div
            className={styles.surface}
            style={{ "--zoom": view.zoom } as CSSProperties}
            role="application"
            tabIndex={0}
            {...interactions}
            aria-label={t(renderer === "map" ? "exploreMap" : "explore")}
            aria-busy={!ready}
            aria-describedby={`${position} ${help}`}
          >
            {!ready && <p className={styles.notice}>{t("loading")}</p>}
            {renderer === "map" ? (
              <CanvasMap view={view} room={room} available={available} onReady={onReady} onFailure={unavailable} />
            ) : (
              <RendererBoundary onFailure={showMap}>
                <Suspense fallback={null}>
                  <Earth
                    view={view}
                    room={room}
                    available={available}
                    visible={visible}
                    simplified={simplified}
                    onSlow={simplified ? showMap : simplify}
                    onReady={onReady}
                    onFailure={showMap}
                  />
                </Suspense>
              </RendererBoundary>
            )}
            {ready && presence.view && (
              <ActivityOverlay
                view={view}
                presence={presence.view}
                available={available}
                onSelect={onSelect}
                simplified={simplified}
                animated={animated && presence.status === "live"}
              />
            )}
          </div>
          <span className="sr-only" id={help}>{t("instructions")}</span>
          <span id={position} className={styles.position}>
            <span className="sr-only">{t("position", { coordinates })}</span>
            <span aria-hidden>{coordinates}</span>
          </span>
          <div className={styles.controls} data-navigation>
            {[
              { Icon: Plus, label: t("zoomIn"), action: () => zoom(0.25), disabled: !canZoomIn },
              { Icon: Minus, label: t("zoomOut"), action: () => zoom(-0.25), disabled: !canZoomOut },
              {
                Icon: LocateFixed,
                label: room === "BR" || room === "US" ? t(`reset.${room}`) :
                  t("reset.country", { country: countryName(room, locale) }),
                action: reset, disabled: false,
              },
            ].map(({ Icon, label, action, disabled }) => (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size="icon"
                title={label}
                aria-label={label}
                onClick={action}
                disabled={disabled}
                className="rounded-none focus-visible:z-10 focus-visible:ring-ring max-[761px]:size-11"
              >
                <Icon aria-hidden strokeWidth={1.7} />
              </Button>
            ))}
          </div>
        </>
      )}
      {expanded && <div className={styles.actions} data-search-actions>{controls}</div>}
      {expanded && <span aria-hidden className={styles.pulse} data-pulse />}
    </figure>
  );
}
