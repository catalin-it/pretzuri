import { describe, expect, it } from "vitest";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

/** A fake PostgREST: `total` rows, at most `cap` returned per request (like PGRST_DB_MAX_ROWS). */
function fakeTable(total: number, cap = 1000) {
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap, total);
    return { data: Array.from({ length: Math.max(0, end - from) }, (_, i) => from + i), error: null };
  };
  return { page, calls };
}

describe("fetchAllRows", () => {
  it("reads past the 1000-row cap without gaps or duplicates", async () => {
    const t = fakeTable(2500);
    const rows = await fetchAllRows(t.page);
    expect(rows).toHaveLength(2500);
    expect(new Set(rows).size).toBe(2500);
    expect(rows.at(-1)).toBe(2499);
    expect(t.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("stops after one short page, and on an exact multiple after one empty page", async () => {
    expect((await fetchAllRows(fakeTable(3).page))).toEqual([0, 1, 2]);
    const t = fakeTable(2000);
    expect(await fetchAllRows(t.page)).toHaveLength(2000);
    expect(t.calls).toHaveLength(3);
    expect(await fetchAllRows(fakeTable(0).page)).toEqual([]);
  });

  it("honours max and a smaller page size", async () => {
    const t = fakeTable(5000);
    expect(await fetchAllRows(t.page, { max: 1500 })).toHaveLength(1500);
    expect(t.calls.at(-1)).toEqual([1000, 1499]);
    expect(await fetchAllRows(fakeTable(25).page, { pageSize: 10 })).toHaveLength(25);
  });

  it("throws on an error instead of returning a partial list", async () => {
    let n = 0;
    const page = async (from: number) =>
      ++n === 2 ? { data: null, error: { message: "boom" } } : { data: Array.from({ length: 1000 }, (_, i) => from + i), error: null };
    await expect(fetchAllRows(page)).rejects.toThrow("boom");
  });
});
