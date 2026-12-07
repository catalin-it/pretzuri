"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { formatPrice } from "@/lib/format";
import { moveActive, parseSuggestQuery, type Suggestions } from "@/lib/search/suggest";

type Option = { id: string; href: string; label: string; hint: string | null };

const DEBOUNCE_MS = 200;

/**
 * The search input as a WAI-ARIA combobox (list autocomplete). Progressive enhancement: without JavaScript it is the
 * plain input of the GET form; Enter without a highlighted suggestion still submits the form to /cautare.
 */
export function SearchSuggestInput({ defaultValue, placeholder }: { defaultValue: string; placeholder: string }) {
  const t = useTranslations("Search");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState(defaultValue);
  const [data, setData] = useState<Suggestions | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const q = parseSuggestQuery(value);

  useEffect(() => {
    if (q === null) return;
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}&locale=${locale}`, { signal: ctl.signal });
        if (!res.ok) return;
        const body = (await res.json()) as Suggestions;
        // The highlight is reset on typing (onChange), not here: a late response must not move it.
        setData(body);
      } catch {
        // Aborted or offline: keep the plain input behaviour.
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q, locale]);

  // Only show suggestions that belong to the text currently in the box.
  const current = data !== null && q !== null && data.q === q ? data : null;
  const options: Option[] = current
    ? [
        ...current.categories.map((c) => ({ id: `c:${c.path}`, href: `/c/${c.path}`, label: c.name, hint: t("inCategory") })),
        ...current.products.map((p) => ({
          id: `p:${p.slug}`,
          href: `/p/${p.slug}`,
          label: p.title,
          hint: p.minPrice === null ? null : t("fromPrice", { price: formatPrice(p.minPrice, locale) }),
        })),
        ...(current.total > current.products.length
          ? [{ id: "all", href: `/cautare?q=${encodeURIComponent(current.q)}`, label: t("seeAll", { q: current.q, count: current.total }), hint: null }]
          : []),
      ]
    : [];
  const expanded = open && options.length > 0;
  const optionId = (i: number) => `${listId}-o${i}`;

  const go = (o: Option) => {
    setOpen(false);
    router.push(o.href);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (options.length === 0) return;
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(e.key === "ArrowDown" ? 0 : options.length - 1);
        return;
      }
      setActive((a) => moveActive(a, e.key === "ArrowDown" ? 1 : -1, options.length));
    } else if (e.key === "Escape") {
      if (expanded) {
        e.preventDefault();
        setOpen(false);
        setActive(-1);
      }
    } else if (e.key === "Enter") {
      const o = expanded && active >= 0 ? options[active] : undefined;
      if (o) {
        e.preventDefault();
        go(o);
      }
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <input
        id="q"
        name="q"
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={listId}
        aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        maxLength={120}
        className="w-full rounded-lg border border-border bg-background px-3 py-2"
      />
      <ul
        id={listId}
        role="listbox"
        aria-label={t("suggestions")}
        hidden={!expanded}
        className="absolute left-0 right-0 z-40 mt-1 max-h-96 overflow-y-auto rounded-xl border border-border-subtle bg-surface-raised p-1 shadow-lg"
      >
        {options.map((o, i) => (
          <li
            key={o.id}
            id={optionId(i)}
            role="option"
            aria-selected={i === active}
            // mousedown, not click: keeps focus in the input so onBlur does not close the list first.
            onMouseDown={(e) => {
              e.preventDefault();
              go(o);
            }}
            onMouseMove={() => setActive(i)}
            className={`flex cursor-pointer flex-col rounded-lg px-3 py-2 text-sm ${i === active ? "bg-surface" : ""} ${o.id === "all" ? "font-semibold" : ""}`}
          >
            <span className="line-clamp-2">{o.label}</span>
            {o.hint ? <span className="text-xs text-muted">{o.hint}</span> : null}
          </li>
        ))}
      </ul>
      <span className="sr-only" aria-live="polite">
        {open && current ? t("count", { count: options.length }) : ""}
      </span>
    </div>
  );
}
