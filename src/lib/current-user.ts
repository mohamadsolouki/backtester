import { prisma } from "@/lib/prisma";

/**
 * Trade OS is a single-user desktop app: the database lives in the user's own
 * profile folder and there is nobody else to authenticate against. Instead of
 * a login wall, the app resolves (and on first launch creates) one local
 * profile that owns every row.
 *
 * The multi-tenant `userId` columns stay as they are - they cost nothing, and
 * they keep the door open for exporting or syncing a profile later.
 */

const LOCAL_EMAIL = "local@tradeos.app";

let cachedUserId: string | null = null;

export async function requireUser(): Promise<string> {
  if (cachedUserId) return cachedUserId;

  // Prefer whatever profile already owns data - a database restored from a
  // backup will have its own id, and adopting it keeps that data visible.
  const existing = await prisma.user.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (existing) {
    cachedUserId = existing.id;
    return existing.id;
  }

  // upsert rather than create: two server requests can race on first launch.
  const created = await prisma.user.upsert({
    where: { email: LOCAL_EMAIL },
    update: {},
    create: {
      email: LOCAL_EMAIL,
      name: "Trader",
      settings: { create: {} },
    },
    select: { id: true },
  });

  cachedUserId = created.id;
  return created.id;
}

/** Full profile row, for headers and settings screens. */
export async function currentUser() {
  const id = await requireUser();
  return prisma.user.findUniqueOrThrow({ where: { id } });
}
