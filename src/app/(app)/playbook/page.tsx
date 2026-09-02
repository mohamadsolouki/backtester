import { prisma } from "@/lib/prisma";
import { PlaybookView } from "@/components/modules/playbook";
import { toPlaybooks } from "@/lib/playbook-serde";
import { requireUser } from "@/lib/current-user";
import { serializable } from "@/lib/serialize";

export default async function PlaybookPage() {
  const userId = await requireUser();

  const rows = await prisma.playbookSetup.findMany({
    where: { userId },
    include: { screenshots: true },
    orderBy: { createdAt: "desc" },
  });

  const playbooks = toPlaybooks(rows);

  return <PlaybookView playbooks={serializable(playbooks)} />;
}
