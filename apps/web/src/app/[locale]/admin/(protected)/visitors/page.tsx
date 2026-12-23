import { AccessGate } from "@/features/admin/access";
import { Directory } from "@/features/admin/visitors";

export default function Page() {
  return <AccessGate><Directory /></AccessGate>;
}
