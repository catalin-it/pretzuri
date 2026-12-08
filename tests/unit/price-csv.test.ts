import { describe, expect, it } from "vitest";
import { seriesCsv, seriesCsvName } from "@/lib/product/price-chart";

describe("price history CSV", () => {
  const pts = [
    { date: "2026-12-01", min: 1299.5 },
    { date: "2026-12-02", min: 1249 },
  ];
  it("machine-readable: header, ISO dates, decimal point, no thousands separators, CRLF", () => {
    expect(seriesCsv(pts)).toBe("date,lowest_total_price_ron\r\n2026-12-01,1299.50\r\n2026-12-02,1249.00\r\n");
    expect(seriesCsv([])).toBe("date,lowest_total_price_ron\r\n");
  });
  it("file name with the period, slug limited to safe characters", () => {
    expect(seriesCsvName("telefon-x", pts)).toBe("pretzuri-telefon-x-2026-12-01_2026-12-02.csv");
    expect(seriesCsvName('a/b"..\c', [])).toBe("pretzuri-a-b-c.csv");
    expect(seriesCsvName("", [])).toBe("pretzuri-produs.csv");
  });
});
