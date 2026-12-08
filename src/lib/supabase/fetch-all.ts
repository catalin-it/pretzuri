/**
 * PostgREST returns at most PGRST_DB_MAX_ROWS (1000 on our stack) rows per request and truncates silently.
 * fetchAllRows reads a query in pages until a short page, so callers that need every row (GDPR export) get them.
 * `page(from, to)` must apply a stable, unique ordering and `.range(from, to)` (inclusive).
 */
export const DB_PAGE = 1000;

type PageResult<T> = { data: T[] | null; error: { message: string } | null };

export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  { pageSize = DB_PAGE, max = 100_000 }: { pageSize?: number; max?: number } = {},
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < max; from += pageSize) {
    const to = Math.min(from + pageSize, max) - 1;
    const { data, error } = await page(from, to);
    if (error) throw new Error(error.message);
    const got = data ?? [];
    rows.push(...got);
    if (got.length < to - from + 1) break;
  }
  return rows;
}
