import { AccessGate } from "@/features/admin/access";
import { Appeals } from "@/features/admin/appeals";

export default function Page() {
  return <AccessGate><Appeals /></AccessGate>;
}
