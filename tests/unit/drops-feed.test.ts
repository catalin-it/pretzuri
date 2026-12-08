import { describe, expect, it } from "vitest";
import { dropsAtomXml, type DropsFeed } from "@/lib/drops-feed";

const base: DropsFeed = {
  selfUrl: "https://pretzuri.ro/ro/reduceri/atom.xml",
  pageUrl: "https://pretzuri.ro/ro/reduceri",
  locale: "ro",
  title: "Pretzuri: reduceri",
  subtitle: "Omnibus & co",
  host: "pretzuri.ro",
  now: "2026-12-08T10:00:00.000Z",
  entries: [],
};

describe("price drops Atom feed", () => {
  it("valid shell without entries: ids, self/alternate links, updated = now", () => {
    const x = dropsAtomXml(base);
    expect(x.startsWith('<?xml version="1.0" encoding="utf-8"?>')).toBe(true);
    expect(x).toContain('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="ro">');
    expect(x).toContain("<id>tag:pretzuri.ro,2026:drops:ro</id>");
    expect(x).toContain('<link rel="self" type="application/atom+xml" href="https://pretzuri.ro/ro/reduceri/atom.xml"/>');
    expect(x).toContain("<updated>2026-12-08T10:00:00.000Z</updated>");
    expect(x).toContain("<subtitle>Omnibus &amp; co</subtitle>");
    expect(x).not.toContain("<entry>");
  });

  it("entries are escaped, keep their order, feed updated = newest entry", () => {
    const x = dropsAtomXml({
      ...base,
      entries: [
        { key: "7-2026-12-01", title: 'TV <55"> & co', summary: "Shop. Lowest", url: "https://pretzuri.ro/ro/p/tv?a=1&b=2", updated: "2026-12-01T08:00:00Z" },
        { key: "9-2026-12-05", title: "Laptop", summary: "S", url: "https://pretzuri.ro/ro/p/laptop", updated: "2026-12-05T08:00:00Z" },
      ],
    });
    expect(x).toContain("<title>TV &lt;55&quot;&gt; &amp; co</title>");
    expect(x).toContain('href="https://pretzuri.ro/ro/p/tv?a=1&amp;b=2"');
    expect(x).toContain("<id>tag:pretzuri.ro,2026:drop:7-2026-12-01</id>");
    expect(x.indexOf("TV &lt;")).toBeLessThan(x.indexOf("Laptop"));
    expect(x).toMatch(/<\/author>\n<updated>|<updated>2026-12-05T08:00:00.000Z<\/updated>\n<author>/);
    expect(x.match(/<updated>[^<]+<\/updated>/)?.[0]).toBe("<updated>2026-12-05T08:00:00.000Z</updated>");
  });

  it("an invalid entry date falls back to now", () => {
    const x = dropsAtomXml({ ...base, entries: [{ key: "1", title: "a", summary: "b", url: "https://x", updated: "nope" }] });
    expect(x).toContain("<entry><id>tag:pretzuri.ro,2026:drop:1</id><title>a</title>");
    expect(x).toContain("<updated>2026-12-08T10:00:00.000Z</updated><summary>b</summary>");
  });
});
