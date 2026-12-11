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

- Signing (apidoc https://doc.profitshare.com/affiliates/docs/): headers `Date` (RFC 1123 GMT, within 20 s of the
  server clock), `X-PS-Client: <api user>`, `X-PS-Accept: json`, `X-PS-Auth: hex(HMAC-SHA1(api key, METHOD + route +
  "/?" + query + "/" + api user + Date))`, route without leading slash, query with unencoded brackets.
- Limits: 60 calls / 60 s for products and advertisers, 100 / 60 s for affiliate-links; 429 when exceeded. The
  client keeps 1.1 s between calls, waits 61 s after a 429 and retries 5xx / network errors with backoff (3 times),
  30-60 s timeout per call. 20 products per page: about 1 100 products per minute.
- Documented product fields: `link`, `name`, `description`, `image`, `image_original`, `price` (without VAT),
  `price_vat`, `price_discounted`, `brand_name`, `part_number`, `category_name`, `free_shipping`, `last_update`,
  `advertiser_id`, `advertiser_name`. Not documented: product id, EAN, currency, availability.

| Our field | API field (first non-empty wins) |
|---|---|
| id | `product_id`, `id`, `product_code`, `code`, else derived from the shop link (`u-<sha1>`) |
| title / description | `name` / `description` |
| gtin | `ean`, `gtin`, `product_ean`, `barcode` (none documented) |
| brand / mpn | `brand_name` / `part_number`, `part_no`, `manufacturer_code`, `mpn`, `model` |
| category | `category_name` |
| price | `price_vat` (`price_discounted` ignored until the live data shows whether it includes VAT) |
| currency | `currency`, else RON |
| availability | `availability`, `stock` (else unknown) |
| url | `link` |
| affiliate URL | `link` when it is already a `profitshare.ro` link, else created with POST `affiliate-links` (stored on the offer and reused on later runs; `options.create_links: false` turns creation off, `options.link_batch` sets URLs per call) |
| image | `image_original`, `image` |

If link creation fails (e.g. contract not finalized), the offers still import without an affiliate URL: no "Link
afiliat" label and a plain `nofollow` link, and the run message says why. Field names are checked against the live API
with `docker exec pretzuri-<env>-worker-worker-1 node dist/tools/profitshare-probe.js` (prints shapes, hosts only).
