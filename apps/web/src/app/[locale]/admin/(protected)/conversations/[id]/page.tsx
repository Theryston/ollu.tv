import { adminIdSchema } from "@ollu/contracts";
import { notFound } from "next/navigation";
import { AccessGate } from "@/features/admin/access";
import { Conversation } from "@/features/admin/conversation";

export default async function Page({ params }: PageProps<"/[locale]/admin/conversations/[id]">) {
  const { id } = await params;
  if (!adminIdSchema.safeParse({ id }).success) notFound();
  return <AccessGate><Conversation id={id} /></AccessGate>;
}
