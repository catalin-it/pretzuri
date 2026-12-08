import { describe, expect, it } from "vitest";
import { latestOfferCheck } from "@/lib/product/freshness";
import { formatDateTime } from "@/lib/format";

describe("latestOfferCheck", () => {
  it("picks the newest valid timestamp", () => {
    expect(
      latestOfferCheck([
        { last_seen_at: "2026-12-08T10:00:00+00:00" },
        { last_seen_at: null },
        { last_seen_at: "not a date" },
        { last_seen_at: "2026-12-08T12:30:00+02:00" },
      ]),
    ).toBe("2026-12-08T10:30:00.000Z");
    expect(latestOfferCheck([])).toBeNull();
    expect(latestOfferCheck([{ last_seen_at: null }])).toBeNull();
  });
});

describe("formatDateTime", () => {
  it("uses Romania's time zone and a 24-hour clock", () => {
    expect(formatDateTime("2026-12-08T12:05:00Z", "ro")).toBe("08.12.2026, 14:05");
    expect(formatDateTime("2026-07-01T21:30:00Z", "en")).toBe("02/07/2026, 00:30");
  });
});
