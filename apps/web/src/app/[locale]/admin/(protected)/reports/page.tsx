import { AccessGate } from "@/features/admin/access";
import { ReportQueue } from "@/features/admin/report-queue";

export default function Page() {
  return <AccessGate><ReportQueue /></AccessGate>;
}
