import { useTranslations } from "next-intl";
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

type Grip = {
  id: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  moved: boolean;
};

function fraction(distance: number, available: number) {
  return Math.max(0, Math.min(1, distance / Math.max(1, available)));
}

export function SelfView({ children }: { children: ReactNode }) {
  const t = useTranslations("conversation");
  const origins = useTranslations("home.origins");
  const bounds = useRef<HTMLDivElement>(null);
  const grip = useRef<Grip | null>(null);
  const [position, setPosition] = useState({ x: 1, y: 1, dragging: false });

  function grab(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    const tile = event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    grip.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY,
      offsetX: (event.clientX - tile.left) / tile.width,
      offsetY: (event.clientY - tile.top) / tile.height,
      moved: false,
    };
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const hold = grip.current;
    if (!bounds.current || hold?.id !== event.pointerId || !event.currentTarget.hasPointerCapture(hold.id)) return;
    if (!hold.moved && Math.hypot(event.clientX - hold.startX, event.clientY - hold.startY) < 4) return;
    hold.moved = true;
    const area = bounds.current.getBoundingClientRect();
    const tile = event.currentTarget.getBoundingClientRect();
    setPosition({
      x: fraction(event.clientX - area.left - hold.offsetX * tile.width, area.width - tile.width),
      y: fraction(event.clientY - area.top - hold.offsetY * tile.height, area.height - tile.height),
      dragging: true,
    });
  }

  function snap(event: PointerEvent<HTMLButtonElement>) {
    if (grip.current?.id !== event.pointerId) return;
    setPosition(({ x, y }) => ({ x: Math.round(x), y: Math.round(y), dragging: false }));
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { x, y, dragging } = position;
    if (dragging) return;
    switch (event.key) {
      case "ArrowLeft": setPosition({ x: 0, y, dragging }); break;
      case "ArrowRight": setPosition({ x: 1, y, dragging }); break;
      case "ArrowUp": setPosition({ x, y: 0, dragging }); break;
      case "ArrowDown": setPosition({ x, y: 1, dragging }); break;
      default: return;
    }
    event.preventDefault();
  }

  // Opposite percentage offsets keep the tile within the frame even as the chat resizes it.
  const left = `${position.x * 100}%`;
  const top = `${position.y * 100}%`;
  return (
    <div ref={bounds} data-enter className="peer pointer-events-none absolute inset-(--gap)"
      data-side={position.x < .5 ? "left" : "right"}>
      <button type="button" aria-label={t("selfViewMove")} title={t("selfViewMove")}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        className={cn(
          "pointer-events-auto absolute grid aspect-4/3 w-[min(clamp(min(30cqw,90px),min(34cqw,33cqh),220px),85cqh)] cursor-grab touch-none place-items-center overflow-hidden rounded-lg border border-white/60 bg-[#101716] shadow-lg select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:cursor-grabbing lg:rounded-xl lg:border-2",
          !position.dragging && "motion-safe:transition-[left,top,translate] motion-safe:duration-250 motion-safe:ease-out",
        )}
        style={{ left, top, translate: `-${left} -${top}` }}
        onPointerDown={grab} onPointerMove={move} onLostPointerCapture={snap} onKeyDown={onKeyDown}
        onClick={(event) => {
          if (event.detail && grip.current?.moved) return;
          setPosition(({ x, y }) => ({ x: 1 - y, y: x, dragging: false }));
        }}>
        {children}
        <span className="absolute bottom-1 left-1 rounded-sm bg-black/60 px-1.5 py-0.5 text-[10px] font-medium backdrop-blur-sm lg:bottom-2 lg:left-2 lg:rounded-md lg:px-2 lg:py-1 lg:text-xs">
          {origins("you")}
        </span>
      </button>
    </div>
  );
}
