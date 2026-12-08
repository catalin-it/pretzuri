import { sparkPoints } from "@/lib/admin/feed-health";

/** Tiny trend line; the values are also given as text for screen readers (role="img" + label). */
export function Sparkline({ values, label, width = 120, height = 28 }: { values: number[]; label: string; width?: number; height?: number }) {
  if (values.length === 0) return <span className="text-sm text-muted">–</span>;
  return (
    <svg role="img" aria-label={label} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="text-accent">
      <polyline points={sparkPoints(values, width, height)} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
