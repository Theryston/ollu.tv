import { Skeleton } from "@/components/ui/skeleton";
import { AdminLoading } from "@/features/admin/loading";

export default function Loading() {
  return <><Skeleton className="h-9 w-48" /><AdminLoading /></>;
}
