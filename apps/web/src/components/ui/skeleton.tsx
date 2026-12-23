import { cn } from "@/lib/utils";

export function Skeleton({ className, label }: { className?: string; label?: string }) {
  return (
    <span data-slot="skeleton" role={label ? "status" : undefined} aria-hidden={label ? undefined : true}
      className={cn("block rounded-md bg-foreground/10 motion-safe:animate-pulse", className)}>
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

export function LoadingRows({ label, count = 3 }: { label: string; count?: number }) {
  return (
    <div role="status" className="divide-y divide-divider">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <div className="flex-1 space-y-2">
            <Skeleton className={i % 2 ? "h-4 w-2/5" : "h-4 w-3/5"} />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full sm:w-24" />
        </div>
      ))}
    </div>
  );
}
