import { prisma } from "@/lib/prisma";
import { ContextEngineView } from "@/components/modules/context-engine";
import { requireUser } from "@/lib/current-user";

export default async function ContextEnginePage() {
  const userId = await requireUser();

  const opportunities = await prisma.opportunity.findMany({
    where: { userId },
    include: { contextTags: true, entries: true },
    orderBy: { plannedAt: "desc" },
  });

  return <ContextEngineView opportunities={JSON.parse(JSON.stringify(opportunities))} />;
}
