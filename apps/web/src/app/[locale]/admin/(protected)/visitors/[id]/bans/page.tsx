import { adminIdSchema } from "@ollu/contracts";
import { notFound } from "next/navigation";
import { AccessGate } from "@/features/admin/access";
import { BansPage } from "@/features/admin/bans";

export default async function Page({ params }: PageProps<"/[locale]/admin/visitors/[id]/bans">) {
  const { id } = await params;
  if (!adminIdSchema.safeParse({ id }).success) notFound();
  return <AccessGate><BansPage id={id} /></AccessGate>;
}
