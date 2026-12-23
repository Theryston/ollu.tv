import { useTranslations } from "next-intl";
import { LoadingRows, Skeleton } from "@/components/ui/skeleton";

export function AdminLoading({ detail = false }: { detail?: boolean }) {
  const t = useTranslations("admin");
  return (
    <section aria-busy className="space-y-4">
      {detail && <div className="grid gap-4 rounded-xl border bg-card p-5">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-11 w-36" />
      </div>}
      <div className="overflow-hidden rounded-xl border bg-card">
        <LoadingRows label={t("pending")} count={detail ? 3 : 6} />
      </div>
    </section>
  );
}
