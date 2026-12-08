import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// WCAG 2.2 contrast of the design tokens in globals.css (light theme). Text pairs need 4.5:1 (AA, normal text);
// UI parts (borders of inputs, focus ring, icons) need 3:1 (SC 1.4.11). Translucent tokens are blended over white.

const css = readFileSync("src/app/globals.css", "utf8");
const token = (name: string): string => {
  const m = new RegExp(`--${name}:\s*([^;]+);`).exec(css);
  if (!m) throw new Error(`token ${name} missing`);
  return m[1].trim();
};

type RGB = [number, number, number];
function parse(v: string, over: RGB = [255, 255, 255]): RGB {
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as RGB;
  const rgba = /^rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\)$/.exec(v);
  if (rgba) {
    const a = Number(rgba[4]);
    return [1, 2, 3].map((i, k) => Math.round(Number(rgba[i]) * a + over[k] * (1 - a))) as RGB;
  }
  throw new Error(`unsupported color ${v}`);
}
const lum = ([r, g, b]: RGB) => {
  const c = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c(r) + 0.7152 * c(g) + 0.0722 * c(b);
};
const ratio = (a: RGB, b: RGB) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const TEXT = ["text", "text-muted", "accent-text", "price-drop", "promoted"];
const BACKGROUNDS = ["background", "surface", "surface-raised", "accent-soft", "promoted-soft"];

describe("design token contrast (WCAG AA)", () => {
  for (const fg of TEXT) {
    for (const bg of BACKGROUNDS) {
      it(`${fg} on ${bg} >= 4.5`, () => {
        expect(ratio(parse(token(fg)), parse(token(bg))), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
  for (const bg of ["accent", "accent-hover"]) {
    it(`accent-contrast on ${bg} >= 4.5`, () => {
      expect(ratio(parse(token("accent-contrast")), parse(token(bg)))).toBeGreaterThanOrEqual(4.5);
    });
  }
  for (const ui of ["border", "focus-ring", "accent"]) {
    for (const bg of ["background", "surface"]) {
      it(`${ui} (UI) on ${bg} >= 3`, () => {
        expect(ratio(parse(token(ui)), parse(token(bg)))).toBeGreaterThanOrEqual(3);
      });
    }
  }
});
