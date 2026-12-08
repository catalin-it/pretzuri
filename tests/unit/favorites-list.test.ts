import { describe, expect, it } from "vitest";
import { changeSinceAdded, favoritesHref, parseFavoriteSort, sortFavorites, type ListedFavorite } from "@/lib/account/favorites-list";

const f = (title: string, atAdd: number | null, now: number | null): ListedFavorite => ({
  price_at_add: atAdd,
  product: { title, min_price: now === null ? null : String(now) },
});

describe("favorites list", () => {
  it("parses the sort with a safe default", () => {
    expect(parseFavoriteSort("scaderi")).toBe("scaderi");
    expect(parseFavoriteSort(["pret"])).toBe("pret");
    expect(parseFavoriteSort("x")).toBe("recente");
    expect(parseFavoriteSort(undefined)).toBe("recente");
  });
  it("signed change since added", () => {
    expect(changeSinceAdded(f("a", 200, 150))).toBeCloseTo(-0.25);
    expect(changeSinceAdded(f("a", 100, 110))).toBeCloseTo(0.1);
    expect(changeSinceAdded(f("a", 100, 100))).toBe(0);
    expect(changeSinceAdded(f("a", null, 100))).toBeNull();
  });
  it("sorts by drop, by price and by title; unknown last, stable", () => {
    const list = [f("up", 100, 120), f("old", null, 50), f("big", 200, 100), f("small", 100, 95), f("none", 100, null)];
    expect(sortFavorites(list, "scaderi").map((x) => x.product.title)).toEqual(["big", "small", "up", "old", "none"]);
    expect(sortFavorites(list, "pret").map((x) => x.product.title)).toEqual(["old", "small", "big", "up", "none"]);
    expect(sortFavorites(list, "recente")).toEqual(list);
    expect(sortFavorites([f("Ștampilă", 1, 1), f("sac", 1, 1), f("Zar", 1, 1)], "produs").map((x) => x.product.title)).toEqual([
      "sac",
      "Ștampilă",
      "Zar",
    ]);
  });
  it("links", () => {
    expect(favoritesHref("recente")).toBe("/cont/favorite");
    expect(favoritesHref("pret")).toBe("/cont/favorite?ordine=pret");
  });
});
