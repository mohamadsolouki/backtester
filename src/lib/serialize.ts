/**
 * Deep-clones a server value into plain JSON for a Client Component prop.
 *
 * Prisma hands back `Decimal` and `Date` instances. Neither survives the
 * server/client boundary, so every page that feeds a view has to flatten its
 * query result first. Each view declares its own `Serialized*` prop type
 * describing what actually lands (Decimal -> string, Date -> ISO string), and
 * that contract is what type-checks the call site.
 *
 * Deliberately loose in its return type: the precise shape is the view's
 * declaration, not this function's guess at it.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function serializable(value: unknown): any {
  return JSON.parse(JSON.stringify(value));
}
