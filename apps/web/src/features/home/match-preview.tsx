"use client";

import type { CountryRoom, MatchView } from "@ollu/contracts";
import { ArrowLeft, LocateFixed, Minus, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useLocale, useTranslations } from "next-intl";
import { Component, type CSSProperties, type ReactNode, Suspense, useCallback, useEffect, useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConversationPreview, type PreviewActions } from "@/features/conversation/conversation-preview";
import { countryName } from "@/features/presence/location-name";
import { globeActivity } from "./globe/activity";
import { ActivityOverlay } from "./globe/activity-overlay";
import { CanvasMap } from "./globe/canvas-map";
import { Destination, destination } from "./globe/destination";
import { useGlobeView } from "./globe/view";
import styles from "./match-preview.module.css";
import { PresenceStatus } from "./presence-status";
import type { Presence } from "./use-presence";
import { useSearchExpansion } from "./use-search-expansion";

const noOtherTerritories: CountryRoom[] = [];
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
  onSelect: ((country: CountryRoom) => void) | undefined;
  searchState: Exclude<MatchView, { status: "idle" }> | "idle" | "starting";
  controls: ReactNode;
  conversation: PreviewActions;
};

export function MatchPreview({
  room, mode, presence, available, onSelect, searchState, controls, conversation,
}: PreviewProps) {
  const t = useTranslations("home.globe");
  const locale = useLocale();
  const status = useTranslations("home.search");
  const chat = useTranslations("conversation");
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
  const state = typeof searchState === "string" ? searchState : searchState.status;
  const expanded = state !== "idle";
  const pair = typeof searchState !== "string" && "partner" in searchState ? searchState : undefined;
  const [exploringPair, setExploringPair] = useState<string>();
  const confirmed = pair?.status === "matched" && pair.controls && presence.status === "live" ? pair : null;
  const inConversation = !!confirmed && exploringPair !== confirmed.pairId;
  const title = pair && status(presence.status === "stale" ? "reconnecting" : pair.status);
  useEffect(() => {
    if (!title) return;
    const previous = document.title;
    document.title = `${title} — Ollu.tv`;
    return () => {
      if (document.title === `${title} — Ollu.tv`) document.title = previous;
    };
  }, [title]);
  const result = destination(pair, presence.view);
  const settled = !!pair || state === "departed";
  const searching = state === "searching" || state === "waiting-for-new" || state === "starting";
  const activity = useMemo(() => presence.view && globeActivity(presence.view), [presence.view]);
  const [destinationId, setDestinationId] = useState<string>();
  const city = searching && activity
    ? activity.destinations.find(({ id }) => id === destinationId) ?? activity.destinations[0] : undefined;
  const { view, reset, zoom, canZoomIn, canZoomOut, observe, interactions, animated, visible, paused } =
    useGlobeView(room, activity?.viewer, expanded, result?.point ?? city, pair?.pairId);
  const connecting = state === "connecting";
  const territory = connecting ? status("connecting") : pair && !result?.point ? status(pair.status) : undefined;
  const highlight = territory ? (connecting && animated ? "pulse" : "steady")
    : searching && !city && animated && presence.status === "live" ? "sweep" : undefined;
  const territories = connecting || settled ? noOtherTerritories : available;
  const panel = useSearchExpansion(expanded, settled, observe);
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
      <figcaption className={inConversation ? "hidden" : styles.caption}>
        <PresenceStatus {...presence} paired={!!pair} />
        <span className="shrink-0 font-mono text-xs font-semibold text-primary">{room} · {mode}</span>
      </figcaption>
      {expanded && <span aria-hidden className={styles.backdrop} data-backdrop />}
      {renderer === "unavailable" ? (
        <p className={styles.notice}>{t("unavailable")}</p>
      ) : (
        <>
          <div
            className={styles.surface}
            inert={inConversation}
            style={{ "--zoom": view.zoom.toFixed(6) } as CSSProperties}
            role="application"
            tabIndex={0}
            {...interactions}
            aria-label={t(renderer === "map" ? "exploreMap" : "explore")}
            aria-busy={!ready}
            aria-describedby={settled ? help : `${position} ${help}`}
          >
            {!ready && <p className={styles.notice}>{t("loading")}</p>}
            <div className={styles.geography} data-cropped={expanded && view.zoom > 1.12}
              role={territory ? "img" : undefined}
              aria-label={territory ? `${territory} · ${countryName(room, locale)}` : undefined}>
              {renderer === "map" ? (
                <CanvasMap view={view} room={room} available={territories} highlight={highlight}
                  onReady={onReady} onFailure={unavailable} />
              ) : (
                <RendererBoundary onFailure={showMap}>
                  <Suspense fallback={null}>
                    <Earth
                      view={view}
                      room={room}
                      available={territories}
                      highlight={highlight}
                      visible={visible}
                      simplified={simplified}
                      onSlow={simplified ? showMap : simplify}
                      onReady={onReady}
                      onFailure={showMap}
                    />
                  </Suspense>
                </RendererBoundary>
              )}
            </div>
            {ready && result?.point && <Destination result={result} view={view} simplified={simplified} />}
            {ready && (state === "idle" || searching) && presence.view && activity && (
              <ActivityOverlay
                view={view}
                presence={presence.view}
                activity={activity}
                searching={searching}
                destinationId={destinationId}
                setDestinationId={setDestinationId}
                available={available}
                onSelect={onSelect}
                simplified={simplified}
                animated={animated && presence.status === "live"}
              />
            )}
          </div>
          <span className="sr-only" id={help}>
            {expanded && onSelect && t("changeTarget")}{" "}
            {t(pair ? "destinationInstructions" : expanded ? "searchInstructions" : "instructions")}
          </span>
          {!settled && <span id={position} className={styles.position}>
            <span className="sr-only">{t("position", { coordinates })}</span>
            <span aria-hidden>{coordinates}</span>
          </span>}
          <div className={inConversation ? "hidden" : styles.controls} data-navigation>
            {[
              { Icon: Plus, label: t("zoomIn"), action: () => zoom(0.25), disabled: !canZoomIn },
              { Icon: Minus, label: t("zoomOut"), action: () => zoom(-0.25), disabled: !canZoomOut },
              {
                Icon: LocateFixed,
                label: pair ? t("showDestination") : expanded ? t("tracking") : room === "BR" || room === "US" ? t(`reset.${room}`) :
                  t("reset.country", { country: countryName(room, locale) }),
                action: reset, disabled: false,
              },
            ].map(({ Icon, label, action, disabled }) => expanded && action === reset && !paused ? null : (
              <Button
                key={label}
                type="button"
                variant="ghost"
                size={expanded && action === reset ? "default" : "icon"}
                title={label}
                aria-label={label}
                onClick={action}
                disabled={disabled}
                className={`rounded-none focus-visible:z-10 focus-visible:ring-ring ${
                  expanded && action === reset ? "text-primary" : "max-[761px]:size-11"
                }`}
              >
                <Icon aria-hidden strokeWidth={1.7} />
                {expanded && action === reset && label}
              </Button>
            ))}
          </div>
        </>
      )}
      {expanded && !inConversation && (
        <div className={styles.actions} data-search-actions>
          {confirmed && (
            <Button type="button" variant="ghost" autoFocus className="mt-1 min-h-11 w-full text-primary"
              onClick={() => setExploringPair(undefined)}>
              <ArrowLeft aria-hidden /> {chat("back")}
            </Button>
          )}
          {controls}
        </div>
      )}
      {inConversation && (
        <ConversationPreview key={confirmed.pairId} mode={confirmed.group.mode} partner={confirmed.partner}
          {...conversation} showGlobe={() => setExploringPair(confirmed.pairId)}
          globeReady={ready || renderer === "unavailable"} />
      )}
      {expanded && <span aria-hidden className={styles.pulse} data-pulse />}
    </figure>
  );
}
