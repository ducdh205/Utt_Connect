export const unique = <T>(items: Iterable<T>): T[] => [...new Set(items)];

/** Các dòng theo đúng thứ tự `ids`; id không có dòng tương ứng thì bỏ qua. */
export function pickInOrder<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
