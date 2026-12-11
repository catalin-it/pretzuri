import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCategoryTree, type Facets, type ListingItem } from "@/lib/catalog/queries";
import { categoryName } from "@/lib/catalog/names";
import { formatNumber } from "@/lib/format";
import {
  type ListingParams,
  type Sort,
  SORTS,
  SPEC_PREFIX,
  hasFilters,
  toQueryString,
  totalPages,
} from "@/lib/listing/params";
import { specText } from "@/lib/storage";
import { ProductCard } from "./product-card";
import { ListingPager } from "./listing-pager";
import { getFavoriteIds } from "@/lib/account/queries";
import { AutoSubmitSelect } from "./auto-submit-select";

/** Cards in the first viewport (one row on desktop, two on phones): their images are not lazy-loaded. */
const ABOVE_FOLD_CARDS = 4;
/** Top-level categories offered when a search without filters finds nothing. */
const EMPTY_CATEGORIES = 8;

type Props = {
  params: ListingParams;
  items: ListingItem[];
  total: number;
  facets: Facets;
  /** Path without locale, e.g. "/cautare" or "/c/it-electronice/laptopuri". */
  basePath: string;
  defaultSort: Sort;
};

const FORM_ID = "listing-filters";

/** Results + facets + sort + pagination. Plain GET form and links: works without JavaScript. */
export async function ListingView({ params, items, total, facets, basePath, defaultSort }: Props) {
  const [t, locale, favorites] = await Promise.all([
    getTranslations("Listing"),
    getLocale() as Promise<Locale>,
    getFavoriteIds(items.map((i) => Number(i.id))),
  ]);
  const pages = totalPages(total);
  const action = `/${locale}${basePath}`;
  const sorts = SORTS.filter((s) => s !== "relevance" || params.q);
  const href = (over: Partial<ListingParams>) => `${basePath}${toQueryString({ ...params, ...over }, defaultSort)}`;
  const specEntries = Object.entries(facets.specs).filter(([, vals]) => vals.length > 0);
  const filtered = hasFilters(params);
  const resetHref = href({ priceMin: null, priceMax: null, brandIds: [], merchantIds: [], inStock: false, freeShipping: false, specs: {}, page: 1 });
  // A search that finds nothing even without filters: point to the biggest top-level categories instead.
  const emptyCategories =
    items.length === 0 && !filtered && basePath === "/cautare"
      ? (await getCategoryTree())
          .filter((c) => c.parent_id === null && Number(c.product_count) > 0)
          .sort((a, b) => Number(b.product_count) - Number(a.product_count))
          .slice(0, EMPTY_CATEGORIES)
      : [];

  const filters = (
    <form id={FORM_ID} method="get" action={action} className="flex flex-col gap-5">
      {params.q ? <input type="hidden" name="q" value={params.q} /> : null}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold">{t("price")}</legend>
        <div className="flex items-center gap-2">
          <label className="flex flex-1 flex-col text-sm">
            {t("priceMin")}
            <input
              type="number"
              name="pret_min"
              min={0}
              step="any"
              inputMode="decimal"
              defaultValue={params.priceMin ?? ""}
              placeholder={facets.price.min !== null ? String(Math.floor(Number(facets.price.min))) : ""}
              className="w-full rounded-lg border border-border bg-background px-2 py-1"
            />
          </label>
          <label className="flex flex-1 flex-col text-sm">
            {t("priceMax")}
            <input
              type="number"
              name="pret_max"
              min={0}
              step="any"
              inputMode="decimal"
              defaultValue={params.priceMax ?? ""}
              placeholder={facets.price.max !== null ? String(Math.ceil(Number(facets.price.max))) : ""}
              className="w-full rounded-lg border border-border bg-background px-2 py-1"
            />
          </label>
        </div>
      </fieldset>
      {facets.inStock > 0 || facets.freeShipping > 0 || params.inStock || params.freeShipping ? (
        <FacetGroup legend={t("availability")}>
          <Check name="in_stoc" value="1" checked={params.inStock}>
            {t("inStockOnly")} <span className="text-muted">({formatNumber(facets.inStock, locale)})</span>
          </Check>
          <Check name="transport_gratuit" value="1" checked={params.freeShipping}>
            {t("freeShippingOnly")} <span className="text-muted">({formatNumber(facets.freeShipping, locale)})</span>
          </Check>
        </FacetGroup>
      ) : null}
      {facets.brands.length > 0 ? (
        <FacetGroup legend={t("brands")}>
          {facets.brands.map((b) => (
            <Check key={b.id} name="brand" value={String(b.id)} checked={params.brandIds.includes(b.id)}>
              {b.name} <span className="text-muted">({formatNumber(b.count, locale)})</span>
            </Check>
          ))}
        </FacetGroup>
      ) : null}
      {facets.merchants.length > 0 ? (
        <FacetGroup legend={t("merchants")}>
          {facets.merchants.map((m) => (
            <Check key={m.id} name="magazin" value={String(m.id)} checked={params.merchantIds.includes(m.id)}>
              {m.name} <span className="text-muted">({formatNumber(m.count, locale)})</span>
            </Check>
          ))}
        </FacetGroup>
      ) : null}
      {specEntries.map(([key, vals]) => (
        <FacetGroup key={key} legend={key}>
          {vals.map((v) => {
            const value = specText(v.value);
            return (
              <Check key={value} name={SPEC_PREFIX + key} value={value} checked={(params.specs[key] ?? []).includes(value)}>
                {value} <span className="text-muted">({formatNumber(v.count, locale)})</span>
              </Check>
            );
          })}
        </FacetGroup>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="rounded-lg bg-accent px-4 py-2 font-semibold text-accent-contrast hover:bg-accent-hover">
          {t("apply")}
        </button>
        {filtered ? (
          <Link href={resetHref} className="underline">
            {t("reset")}
          </Link>
        ) : null}
      </div>
    </form>
  );

  return (
    <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
      {/* One form only (ids must be unique): after the results on phones, a sidebar from md up. */}
      <aside id="filtre" aria-label={t("filters")} className="order-2 md:order-1">
        <h2 className="mb-3 text-lg font-semibold md:sr-only">{t("filters")}</h2>
        {filters}
      </aside>
      <section aria-labelledby="results-heading" className="order-1 flex flex-col gap-4 md:order-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id="results-heading" role="status" className="text-muted">
            {t("results", { count: total })}
          </p>
          <a href="#filtre" className="text-sm underline md:hidden">
            {t("filters")}
          </a>
          <div className="flex items-center gap-2">
            <label htmlFor="sort" className="text-sm">
              {t("sortLabel")}
            </label>
            <AutoSubmitSelect
              id="sort"
              name="sort"
              form={FORM_ID}
              defaultValue={params.sort}
              className="rounded-lg border border-border bg-background px-2 py-1"
            >
              {sorts.map((s) => (
                <option key={s} value={s}>
                  {t(`sort.${s}`)}
                </option>
              ))}
            </AutoSubmitSelect>
            <noscript>
              <button type="submit" form={FORM_ID} className="rounded-lg border border-border px-2 py-1 text-sm">
                {t("sortApply")}
              </button>
            </noscript>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-surface p-6" data-testid="listing-empty">
            <h2 className="font-semibold">{t("emptyTitle")}</h2>
            <p className="text-muted">{filtered ? t("emptyFiltered") : t("emptyBody")}</p>
            {filtered ? (
              <p>
                <Link href={resetHref} className="font-semibold text-accent-text underline">
                  {t("emptyReset")}
                </Link>
              </p>
            ) : null}
            {emptyCategories.length ? (
              <nav aria-labelledby="empty-categories-h">
                <h3 id="empty-categories-h" className="text-sm font-semibold">
                  {t("emptyCategories")}
                </h3>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {emptyCategories.map((c) => (
                    <li key={c.id}>
                      <Link href={`/c/${c.path}`} className="inline-block rounded-full border border-border px-3 py-1 text-sm hover:bg-surface-raised">
                        {categoryName(c, locale)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ) : null}
          </div>
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {items.map((item, i) => (
              <ProductCard
                key={item.id}
                item={item}
                favorite={favorites ? favorites.has(Number(item.id)) : null}
                aboveFold={i < ABOVE_FOLD_CARDS}
              />
            ))}
          </ul>
        )}
        <ListingPager page={params.page} pages={pages} hrefFor={(n) => href({ page: n })} />
      </section>
    </div>
  );
}

function FacetGroup({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 font-semibold">{legend}</legend>
      {/* Padding inside the scroll box: overflow clips the checkboxes' edges and focus rings otherwise. */}
      <div className="flex max-h-64 flex-col gap-1 overflow-y-auto overflow-x-hidden py-0.5 pl-1 pr-1">{children}</div>
    </fieldset>
  );
}

function Check({ name, value, checked, children }: { name: string; value: string; checked: boolean; children: React.ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm">
      <input type="checkbox" name={name} value={value} defaultChecked={checked} className="h-4 w-4 shrink-0 accent-accent" />
      <span className="min-w-0 break-words">{children}</span>
    </label>
  );
}
