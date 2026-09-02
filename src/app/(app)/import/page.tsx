import { prisma } from "@/lib/prisma";
import { getTradingAccounts } from "@/app/actions/accounts";
import { ImportView } from "@/components/modules/import-view";
import { requireUser } from "@/lib/current-user";
import { serializable } from "@/lib/serialize";

export default async function ImportPage() {
  const userId = await requireUser();

  const [batches, accounts] = await Promise.all([
    prisma.importBatch.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    getTradingAccounts(),
  ]);

  return (
    <ImportView
      batches={serializable(batches)}
      accountOptions={accounts.map((a) => ({ id: a.id, name: a.name }))}
    />
  );
}
