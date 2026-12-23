import { adminIdSchema } from "@ollu/contracts";
import { notFound } from "next/navigation";
import { AccessGate } from "@/features/admin/access";
import { ReportDetail } from "@/features/admin/report-detail";

export default async function Page({ params }: PageProps<"/[locale]/admin/reports/[id]">) {
  const { id } = await params;
  if (!adminIdSchema.safeParse({ id }).success) notFound();
  return <AccessGate><ReportDetail id={id} /></AccessGate>;
}
