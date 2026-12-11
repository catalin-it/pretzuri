# Pretzuri direct feed format (v1)

For partner shops that send us their products directly (no affiliate network). Draft; fixtures in
`worker/fixtures/direct-sample.{xml,csv}`.

## Delivery
- A stable HTTPS URL we download periodically (default every 6 hours), optionally with HTTP Basic auth or a token
  in the URL. Gzip (`.gz`) is accepted. Max size 2 GB uncompressed.
- Please support `ETag` or `Last-Modified` so unchanged feeds are skipped.
- Encoding UTF-8. CSV: header row, delimiter `,` or `;`, fields quoted with `"`.
- Products missing from a feed are considered no longer offered and disappear from Pretzuri after the run.

## Fields
| Field | Required | Notes |
|---|---|---|
| `id` | yes | Stable unique product id in your shop (max 100 chars) |
| `title` | yes | Product name as shown on your site |
| `gtin` (alias `ean`) | strongly recommended | EAN-13 / GTIN-8/12/14, digits only |
| `brand` | recommended | Manufacturer brand |
| `mpn` | recommended | Manufacturer part number / model code |
| `category` | yes | Your category path, e.g. `Electronice > Telefoane > Smartphone` |
| `price` | yes | Final price incl. VAT, e.g. `2499.99` (dot or comma decimal) |
| `old_price` | no | Previous price, only if the product is on sale (Omnibus rules apply on your side) |
| `currency` | no | ISO code, default `RON` |
| `availability` | yes | `in_stock`, `limited`, `out_of_stock`, `preorder` |
| `shipping_cost` | recommended | Delivery cost in the same currency; `0` = free. Empty = unknown |
| `shipping_days` | no | Typical delivery time in working days, e.g. `1-3` |
| `url` | yes | Product page URL on your site (HTTPS) |
| `image_url` | recommended | Main image, HTTPS, min 400×400 |
| `description` | no | Plain text, max 5000 chars |
| `specs` | no | XML: `<spec name="RAM">8 GB</spec>`; CSV: `RAM=8 GB|Stocare=256 GB` |

## XML example
```xml
<?xml version="1.0" encoding="UTF-8"?>
<products version="1">
  <product>
    <id>SKU-123</id>
    <title>Samsung Galaxy S24 5G 256GB Onyx Black</title>
    <gtin>8806095299911</gtin>
    <brand>Samsung</brand>
    <mpn>SM-S921BZKGEUE</mpn>
    <category>Telefoane &gt; Smartphone</category>
    <price>3499.99</price>
    <old_price>3999.99</old_price>
    <currency>RON</currency>
    <availability>in_stock</availability>
    <shipping_cost>0</shipping_cost>
    <shipping_days>1-2</shipping_days>
    <url>https://shop.example.ro/p/sku-123</url>
    <image_url>https://shop.example.ro/img/sku-123.jpg</image_url>
    <specs><spec name="Stocare">256 GB</spec><spec name="RAM">8 GB</spec></specs>
  </product>
</products>
```

Affiliate networks (2Performant, Profitshare) use their own feed formats; their field maps live in
`worker/src/adapters/`.

## Affiliate network column maps (worker defaults)
Column/tag names are matched case-insensitively after normalization (`"Image URLs"` → `image_urls`); the first
non-empty candidate wins, `category` joins all present candidates with ` > `. Override per feed source with
`feed_sources.options`, e.g. `{"field_map": {"price": "pret_cu_tva", "category": ["cat1", "cat2"]}, "delimiter": ";",
"encoding": "windows-1250", "item_tag": "item"}`.

| Our field | 2Performant (CSV) | Profitshare (XML `<product>`) |
|---|---|---|
| id | `product_id`, `id`, `unique_id`, `sku` | `product_code`, `product_id`, `id`, `code` |
| title | `title`, `product_name`, `name` | `product_name`, `name`, `title` |
| description | `description`, `short_message` | `product_description`, `description` |
| gtin | `gtin`, `ean`, `barcode`, `upc` | `product_ean`, `ean`, `gtin` |
| brand | `brand`, `manufacturer` | `brand`, `manufacturer`, `product_brand` |
| mpn | `mpn`, `manufacturer_code`, `model`, `part_number` | `product_mpn`, `mpn`, `part_number`, `model` |
| category | `category` + `subcategory` | `category_name` / `category` + `subcategory_name` |
| price | `price`, `sale_price`, `price_vat` | `product_price_vat`, `price_vat`, `product_price`, `price` |
| old_price | `old_price`, `regular_price`, `full_price` | `product_price_old`, `old_price`, `price_old` |
| availability | `availability`, `stock`, `in_stock`, `stock_status` | `product_availability`, `availability`, `stock` |
| active flag (0 = skip row) | `product_active`, `active` | `product_active`, `active` |
| shipping_cost | `shipping_cost`, `shipping`, `delivery_cost` | `shipping_cost`, `delivery_cost` |
| url (product page) | `url`, `product_url`, `link` | `product_url`, `url`, `product_page` |
| affiliate URL (kept unchanged) | `aff_code`, `affiliate_link`, `aff_link`, `generated_link` | `product_link`, `affiliate_link`, `link` |
| image | `image_urls` (first of a comma list), `images`, `image_url` | `image`, `image_url`, `product_image` |

When a network row has no product URL, the affiliate URL is used for both. 2Performant names are partly confirmed by
its public feed guide; the affiliate-export columns and all Profitshare names are unverified defaults: check the
first real feed of each network and adjust `options.field_map`.

## Profitshare affiliate API (worker, since 0.47.0)
A feed source of type `profitshare` whose URL is
`https://api.profitshare.ro/affiliate-products/?filters[advertiser]=<advertiser id>` is read through the signed
Profitshare API instead of being downloaded (`worker/src/profitshare/`). Credentials: `PROFITSHARE_API_USER` /
`PROFITSHARE_API_KEY` from `<env>/worker/profitshare.secret.env` (`infra/nas/set-profitshare-secret.sh`), never logged.

- Signing (checked against the live API on 2026-12-11; the apidoc samples disagree): headers `Date` (RFC 1123 GMT,
  within 20 s), `X-PS-Client: <api user>`, `X-PS-Accept: json`, `X-PS-Auth: hex(HMAC-SHA1(api key, S))` with
  S = METHOD + route + "/?" + query + "/" + user + Date when there is a query, and METHOD + route + "/" + user + Date
  without one (route without slashes, query with unencoded brackets). `tools/profitshare-probe.ts --sign-test`
  re-checks it.
- Limits: 60 calls / 60 s for products and advertisers, 100 / 60 s for affiliate-links; 429 when exceeded. One
  throttle per worker process (1.1 s between calls), 61 s wait after a 429, 3 retries on 5xx / network errors,
  timeout per call. 20 products per page: about 1 100 products per minute.
- Advertisers (live): `id, name, logo, category, url, advertiser_identifier, affiliate_identifier,
  last_update_products, commissions[{type, value}]`. No `affiliate_statuses` (documented, absent). Only advertisers
  with `last_update_products` have a catalog; a few of those still answer HTTP 400 on affiliate-products (account
  not accepted there).
- Products (live): `last_update, link, affiliate_link, name, description, image, image_original, price_vat, price,
  price_discounted, advertiser_id, advertiser_name, category_name, brand_name, part_number, free_shipping`. No id,
  EAN, currency or availability. `part_number` is the shop's own code (unique per row). Several rows can share one
  `link` (shop duplicates, variants on one page).

| Our field | API field (first non-empty wins) |
|---|---|
| id | `product_id`, `id`, `product_code`, `code`, else derived from the shop link (`u-<sha1>`, tracking params dropped); later rows with an already seen link are skipped (counted in the run message) |
| title / description | `name` / `description` |
| gtin | `ean`, `gtin`, `product_ean`, `barcode` (none sent today) |
| brand | `brand_name` |
| mpn | `manufacturer_code`, `mpn`, `model` (none sent today); `part_number` only with `options.field_map {"mpn": "part_number"}` for a shop that sends real manufacturer codes |
| category | `category_name` |
| price | `price_vat` (`price_discounted` ignored until it is clear whether it includes VAT; empty so far) |
| currency | `currency`, else RON |
| availability | `availability`, `stock` (else unknown) |
| shipping_cost | `shipping_cost`; `free_shipping = 1` gives 0 lei, 0 says nothing |
| url | `link` |
| affiliate URL | `affiliate_link` (protocol-relative `//app.profitshare.ro/lps/...`, kept unchanged, `https:` added); else `link` when it is a profitshare.ro link; else created with POST `affiliate-links` once per shop URL and reused (`options.create_links: false` turns creation off, `options.link_batch` sets URLs per call) |
| image | `image_original`, `image` |

If no tracking link can be had, the offer still imports without an affiliate URL: no "Link afiliat" label and a plain
`nofollow` link, and the run message says why. Shapes: `docker exec pretzuri-<env>-worker-worker-1 node
dist/tools/profitshare-probe.js [advertiserId | --scan | --dups <id> | --raw-status | --sign-test]` (hosts only, no
secrets).

## 2Performant affiliate API (worker, since 0.47.0)
A `2performant` feed source whose url is `https://api.2performant.com/affiliate/product_feeds/<feedId>/products?program=<programId>`
is read from the affiliate API instead of a CSV download (no migration; any other url keeps the CSV adapter). The
worker signs in with the account in `<env>/worker/2performant.secret.env` (written by
`infra/nas/set-2performant-secret.sh <env>`, base64 values, never logged): `POST users/sign_in.json` with
`{user:{email,password}}` and the optional `user-key` header; the session headers `access-token`, `client`, `uid`
go on every call, the access token rotates on each answer, a 401 signs in again. One call per second, at most 20
products per page (50/100 give HTTP 422), 429 waits 5 minutes. Before reading, the run checks that the feed belongs
to the program (a wrong `program=` would put another shop's code in the links). A missing page count or an empty
page inside the range fails the run (no expiry).

| Field | API field |
|---|---|
| id | `prid`, else `id` |
| title / brand / gtin / description | `title` / `brand` / `gtin` / `description` |
| category | `category` > `subcategory` |
| price / old price | `price` / `old_price` (JSON numbers rounded to 2 decimals) |
| active | `active` (false rows are skipped) |
| url | `url` (rows that repeat a product URL are variants and are skipped) |
| affiliate URL | quicklink `https://event.2performant.com/events/click?ad_type=quicklink&aff_code=<user.unique_code>&unique=<program.unique_code>&redirect_to=<url>` |
| image | first of `structured_image_urls` |

Applying to programs is only possible in the 2Performant web UI (by the founder). Probe:
`docker exec pretzuri-<env>-worker-worker-1 node dist/tools/twoperformant-probe.js [--programs | --apply-list | --shape <feed> [perpage] | --feed <id>]`
(hosts and counts only).
