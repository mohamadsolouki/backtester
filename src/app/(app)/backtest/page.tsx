import { prisma } from "@/lib/prisma";
import { BacktestView } from "@/components/modules/backtest";
import { requireUser } from "@/lib/current-user";

export default async function BacktestPage() {
  const userId = await requireUser();

  const trades = await prisma.trade.findMany({
    where: { userId, status: "CLOSED" },
    include: {
      ruleBreaks: true,
      opportunity: { include: { contextTags: true } },
      contextTags: true,
    },
    orderBy: [{ openedAt: "desc" }, { createdAt: "asc" }],
  });

  return <BacktestView trades={JSON.parse(JSON.stringify(trades))} />;
}
