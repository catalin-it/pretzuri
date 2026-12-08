"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * A <details> disclosure menu (works without JavaScript) that also closes on Escape (focus back on the summary),
 * on a click outside, and when the page changes (the header stays mounted across client navigations).
 */
export function DismissableDetails({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();
  // Client navigation keeps the header mounted: close the menu whenever the page changes.
  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const close = (focusSummary: boolean) => {
      if (!el.open) return;
      el.open = false;
      if (focusSummary) el.querySelector("summary")?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && el.open) {
        e.preventDefault();
        close(true);
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!el.contains(e.target as Node)) close(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);
  return (
    <details ref={ref} className={className}>
      {children}
    </details>
  );
}
