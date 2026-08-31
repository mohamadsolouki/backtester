/**
 * SQLite has no scalar list columns, so a playbook's condition lists are stored
 * as JSON text. These helpers keep that an implementation detail: every caller
 * above the data layer continues to see `validConditions: string[]`.
 */

/** Row shape as it comes back from Prisma. */
type PlaybookRow = {
  validConditionsJson: string;
  invalidConditionsJson: string;
};

function parseList(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === "string");
  } catch {
    // A hand-edited or truncated value should degrade to an empty list rather
    // than take down the page that renders it.
    return [];
  }
}

export function serializeList(list: string[]): string {
  return JSON.stringify(list.filter(Boolean));
}

/** Replaces the JSON columns with the string[] fields callers expect. */
export function toPlaybook<T extends PlaybookRow>(
  row: T,
): Omit<T, "validConditionsJson" | "invalidConditionsJson"> & {
  validConditions: string[];
  invalidConditions: string[];
} {
  const { validConditionsJson, invalidConditionsJson, ...rest } = row;
  return {
    ...rest,
    validConditions: parseList(validConditionsJson),
    invalidConditions: parseList(invalidConditionsJson),
  };
}

export function toPlaybooks<T extends PlaybookRow>(rows: T[]) {
  return rows.map(toPlaybook);
}
