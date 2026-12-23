import { modeSchema } from "@ollu/contracts";
import { notFound } from "next/navigation";
import { ConversationDemo } from "@/features/home/conversation-demo";

export default async function PreviewPage({ params }: { params: Promise<{ mode: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const mode = modeSchema.safeParse((await params).mode);
  if (!mode.success) notFound();

  return <ConversationDemo mode={mode.data} />;
}
