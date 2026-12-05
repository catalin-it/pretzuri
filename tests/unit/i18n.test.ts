import { describe, expect, it } from "vitest";
import ro from "../../messages/ro.json";
import en from "../../messages/en.json";

function keys(obj: unknown, prefix = ""): string[] {
  if (typeof obj !== "object" || obj === null) return [prefix];
  return Object.entries(obj).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("messages", () => {
  it("ro and en have exactly the same keys", () => {
    expect(keys(en).sort()).toEqual(keys(ro).sort());
  });
  it("has no empty strings", () => {
    for (const msgs of [ro, en]) {
      for (const k of keys(msgs)) {
        const v = k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown>)[p], msgs);
        expect(String(v).trim().length, k).toBeGreaterThan(0);
      }
    }
  });
});

describe("client messages", () => {
  it("every namespace used by a client component is sent to the client", async () => {
    const { readFileSync, readdirSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { CLIENT_NAMESPACES } = await import("../../src/i18n/client-messages");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f)) files.push(p);
      }
    };
    walk("src");
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      if (!/^\s*["']use client["']/m.test(src.replace(/^﻿/, ""))) continue;
      // Only literal namespaces can be checked: no root namespace, no variables, no aliases, no useMessages.
      expect(/useTranslations\(\s*\)/.test(src), `${f} uses the root namespace`).toBe(false);
      expect(/useTranslations\(\s*[^"'\s)]/.test(src), `${f} uses a non-literal namespace`).toBe(false);
      expect(/useTranslations\s+as\s+\w+/.test(src), `${f} aliases useTranslations`).toBe(false);
      expect(/\buseMessages\b/.test(src), `${f} uses useMessages (all messages)`).toBe(false);
      for (const m of src.matchAll(/useTranslations\(\s*["']([\w.]+)["']\s*\)/g)) {
        const ns = m[1];
        const covered = CLIENT_NAMESPACES.some((c) => ns === c || ns.startsWith(`${c}.`));
        expect(covered, `${f}: namespace ${ns} missing from CLIENT_NAMESPACES`).toBe(true);
      }
    }
  });

  it("picks only the listed namespaces, including dotted sub-trees", async () => {
    const { pickClientMessages } = await import("../../src/i18n/client-messages");
    const picked = pickClientMessages(ro as Record<string, unknown>);
    expect(Object.keys(picked).sort()).toContain("Auth");
    expect(picked).not.toHaveProperty("PrivacyPage");
    expect(Object.keys((picked as { Admin: object }).Admin)).toEqual(["mfa"]);
    expect(picked).not.toHaveProperty("TermsPage");
  });
});
