// Atom feed of the price drops page (/[locale]/reduceri/atom.xml): pure builder, unit-tested.
// Same items, order (newest drop first) and Omnibus wording as the page; no tracking parameters in links.
import { xmlEscape } from "@/lib/sitemap";

export const DROPS_FEED_SIZE = 50;
export const DROPS_FEED_HEADERS = {
  "Content-Type": "application/atom+xml; charset=utf-8",
  "Cache-Control": "public, max-age=900",
};

export type FeedEntry = {
  /** Stable per offer AND price period: a new drop of the same offer is a new entry. */
  key: string;
  title: string;
  summary: string;
  url: string;
  updated: string;
};

export type DropsFeed = {
  /** Absolute URL of the feed itself. */
  selfUrl: string;
  /** Absolute URL of the HTML page. */
  pageUrl: string;
  locale: string;
  title: string;
  subtitle: string;
  /** Feed id host, e.g. "pretzuri.ro" (tag URI, RFC 4151). */
  host: string;
  entries: FeedEntry[];
  /** Used when there are no entries. */
  now: string;
};

const iso = (v: string, fallback: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
};

export function dropsAtomXml(f: DropsFeed): string {
  const e = xmlEscape;
  const entries = f.entries.map((x) => ({ ...x, updated: iso(x.updated, f.now) }));
  const updated = entries.reduce((max, x) => (x.updated > max ? x.updated : max), entries.length ? "" : iso(f.now, f.now));
  return [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="${e(f.locale)}">`,
    `<id>tag:${e(f.host)},2026:drops:${e(f.locale)}</id>`,
    `<title>${e(f.title)}</title>`,
    `<subtitle>${e(f.subtitle)}</subtitle>`,
    `<link rel="self" type="application/atom+xml" href="${e(f.selfUrl)}"/>`,
    `<link rel="alternate" type="text/html" href="${e(f.pageUrl)}"/>`,
    `<updated>${updated}</updated>`,
    `<author><name>Pretzuri</name></author>`,
    ...entries.map((x) =>
      [
        `<entry>`,
        `<id>tag:${e(f.host)},2026:drop:${e(x.key)}</id>`,
        `<title>${e(x.title)}</title>`,
        `<link rel="alternate" type="text/html" href="${e(x.url)}"/>`,
        `<updated>${x.updated}</updated>`,
        `<summary>${e(x.summary)}</summary>`,
        `</entry>`,
      ].join(""),
    ),
    `</feed>`,
  ].join("\n");
}
