import { describe, expect, it } from "vitest";
import { isMalformedPath } from "@/lib/security/path";

describe("isMalformedPath", () => {
  it("flags undecodable escapes only", () => {
    expect(isMalformedPath("/ro/p/%E0%A4%A")).toBe(true);
    expect(isMalformedPath("/ro/c/%")).toBe(true);
    expect(isMalformedPath("/ro/c/%C8%9B")).toBe(false);
    expect(isMalformedPath("/ro/cautare")).toBe(false);
  });
});
