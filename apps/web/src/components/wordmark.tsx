export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-[25px] leading-none font-[760] tracking-[-.075em] max-[361px]:gap-1.5 max-[361px]:text-[22px]">
      <svg
        aria-hidden
        width="30"
        height="25"
        viewBox="0 0 30 25"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        className="text-primary"
      >
        <path
          d="M2 15v-3a8.5 8.5 0 1 1 8.5 8.5H7.5A5.5 5.5 0 0 1 2 15Z"
          transform="rotate(-22 10.5 12.5)"
        />
        <path
          d="M11 15v-3a8.5 8.5 0 1 1 8.5 8.5h-3A5.5 5.5 0 0 1 11 15Z"
          transform="rotate(158 19.5 12.5)"
        />
      </svg>
      <span className={compact ? "max-[390px]:sr-only" : undefined}>ollu.tv</span>
    </span>
  );
}
