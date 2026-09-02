import { prisma } from "@/lib/prisma";
import { SopView } from "@/components/modules/sop";
import { requireUser } from "@/lib/current-user";
import { serializable } from "@/lib/serialize";

export default async function SopPage() {
  const userId = await requireUser();

  const documents = await prisma.sOPDocument.findMany({
    where: { userId, active: true },
    include: { versions: { orderBy: { publishedAt: "desc" }, take: 1 } },
    orderBy: { createdAt: "desc" },
  });

  return <SopView documents={serializable(documents)} />;
}
