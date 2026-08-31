/**
 * SQLite has no `INSERT ... ON CONFLICT DO NOTHING` support behind Prisma's
 * `createMany({ skipDuplicates })`, so seeding helpers guard on a count first
 * and fall back to swallowing the unique-constraint error if two calls race.
 */

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

/** Runs an insert, treating a duplicate-key collision as a no-op. */
export async function ignoringDuplicates<T>(
  run: () => Promise<T>,
): Promise<T | null> {
  try {
    return await run();
  } catch (error) {
    if (isUniqueViolation(error)) return null;
    throw error;
  }
}
