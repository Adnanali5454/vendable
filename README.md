<p align="center">
  <img src="docs/assets/banner.svg" alt="Vendable" width="100%" />
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-6366f1?style=flat-square" alt="MIT license" /></a>
  <img src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Stripe-Checkout-635bff?style=flat-square&logo=stripe&logoColor=white" alt="Stripe Checkout" />
  <img src="https://img.shields.io/badge/SDK-none-0ea5e9?style=flat-square" alt="No Stripe SDK" />
  <img src="https://img.shields.io/badge/tests-80-22c55e?style=flat-square" alt="Tests" />
</p>

<h3 align="center">Sell digital products from your own server. Stripe checkout, secure downloads, license keys, discount codes and refunds, with no platform fee.</h3>

<p align="center">
Upload a file, paste a link or turn on license keys, set a price, and share the product page.<br/>
Buyers pay on Stripe, get a receipt with a private access link, and your software can validate their keys over a tiny public API.
</p>

---

## See it in action

<p align="center">
  <img src="docs/assets/hero.png" alt="Vendable hero" width="100%">
</p>

### Demo video

<p align="center">
  <a href="docs/assets/demo.mp4"><img src="docs/assets/demo.gif" alt="Vendable demo: the storefront and a product page, then the admin overview, products, orders, licence keys and discounts" width="88%"></a>
  <br><sub>Screen recording (22 s). Click for the full-quality MP4. Browses the public store and a product page, then signs in to the admin for the overview, products, orders, licence keys and discount codes.</sub>
</p>

### Animated walkthrough

<p align="center">
  <a href="docs/assets/walkthrough.mp4"><img src="docs/assets/walkthrough.gif" alt="Vendable animated walkthrough" width="88%"></a>
  <br><sub>Feature walkthrough. Click for the MP4.</sub>
</p>

### Screenshots

<table>
<tr><td width="50%"><a href="docs/assets/01-store.png"><img src="docs/assets/01-store.png" alt="Storefront"></a><br><b>Storefront</b><br><sub>A clean public store for your digital products.</sub></td><td width="50%"><a href="docs/assets/02-product-page.png"><img src="docs/assets/02-product-page.png" alt="Product page"></a><br><b>Product page</b><br><sub>Price, compare-at price, features and a discount code field.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/03-admin-overview.png"><img src="docs/assets/03-admin-overview.png" alt="Admin overview"></a><br><b>Admin overview</b><br><sub>Revenue, orders, customers and top products.</sub></td><td width="50%"><a href="docs/assets/04-products.png"><img src="docs/assets/04-products.png" alt="Products"></a><br><b>Products</b><br><sub>Files, URLs or licence-key products with sales and revenue.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/05-product-edit.png"><img src="docs/assets/05-product-edit.png" alt="Product editor"></a><br><b>Product editor</b><br><sub>Pricing, delivery, download limits and licence settings.</sub></td><td width="50%"><a href="docs/assets/06-orders.png"><img src="docs/assets/06-orders.png" alt="Orders"></a><br><b>Orders</b><br><sub>Every checkout with status, discount and CSV export.</sub></td></tr>
<tr><td width="50%"><a href="docs/assets/07-licenses.png"><img src="docs/assets/07-licenses.png" alt="Licence keys"></a><br><b>Licence keys</b><br><sub>Issued automatically, with activation seats and revoke.</sub></td><td width="50%"><a href="docs/assets/08-discounts.png"><img src="docs/assets/08-discounts.png" alt="Discount codes"></a><br><b>Discount codes</b><br><sub>Percent or fixed codes with limits and windows.</sub></td></tr>
</table>

### How it works

A buyer checks out through Stripe; the webhook marks the order paid and issues a one-time download link and, for licensed products, a licence key; refunds revoke access.

```mermaid
sequenceDiagram
  participant B as Buyer
  participant S as Vendable store
  participant P as Stripe Checkout
  participant W as Stripe webhook
  participant D as Postgres
  B->>S: choose product + discount code
  S->>P: create checkout session
  P-->>B: pay
  P->>W: checkout.session.completed
  W->>D: order completed, licence key issued
  W-->>B: receipt email with download link
  B->>S: /download/token (limit + expiry)
  Note over W,D: refund event revokes the order and key
```

<sub>All media above was captured from a local run against seeded dummy data (fake names, `example.com` addresses). Stripe is not connected (the admin shows its setup checklist), so no real payment was made; the products, 70 orders and licence keys were seeded with invented data and placeholder files.</sub>

## Table of contents

- [See it in action](#see-it-in-action)
- [Why Vendable](#why-vendable)
- [What you get](#what-you-get)
- [How a purchase works](#how-a-purchase-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Connecting Stripe](#connecting-stripe)
- [Your first product in five minutes](#your-first-product-in-five-minutes)
- [Delivery types](#delivery-types)
- [Discount codes](#discount-codes)
- [License keys and the license API](#license-keys-and-the-license-api)
- [Refunds](#refunds)
- [The buyer's side](#the-buyers-side)
- [Emails](#emails)
- [Outgoing webhooks](#outgoing-webhooks)
- [Scheduled job](#scheduled-job)
- [HTTP API reference](#http-api-reference)
- [Data model](#data-model)
- [Security](#security)
- [Testing](#testing)
- [Deployment](#deployment)
- [Project layout](#project-layout)
- [Known limits](#known-limits)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License and credit](#license-and-credit)

## Why Vendable

Marketplaces for digital goods are easy to start with and expensive to stay on: a cut of every sale on top of card fees, their branding on your checkout, and your customer list on their servers. Rolling your own is a weekend that turns into a month once you handle webhooks arriving twice, download links that get shared, refunds that should cut access, and keys that should only work on three machines. Vendable is that month, already done, in one small Next.js app.

| | Marketplaces | Building it yourself | Vendable |
|---|---|---|---|
| **Fees** | Platform cut plus card fees | Card fees | Card fees only |
| **Checkout** | Their brand | Yours | Stripe Checkout with your product name and image |
| **Delivery** | Files and links | Whatever you build | Files stored in Postgres, private links, license keys |
| **Licensing** | Sometimes, often basic | Weeks of work | Keys, seat limits, expiry, activations, a public API |
| **Refunds** | Manual | Manual | One click, access and keys revoked automatically |
| **Customer data** | Theirs | Yours | Yours, in your Postgres |

## What you get

- **A storefront.** A product list, a product page with features and a formatted description, a buy box with live discount pricing, a success page and a private access page per order.
- **Stripe Checkout without an SDK.** About 140 lines of `fetch` calls you can read in one sitting: sessions with idempotency keys, session lookups, refunds and constant-time webhook signature checks with a replay window.
- **Payment checks that cannot be fooled.** An order is only fulfilled when the Stripe session is paid, belongs to that order, and matches its exact amount and currency.
- **Exactly-once fulfilment.** The webhook and the success page can both try to fulfil the same order at the same moment. The order row is locked, so the receipt, stats, discount usage and license key happen once.
- **Three delivery types.** A file download (stored in Postgres, no S3 needed), a private external link, or a license key only.
- **Download limits.** A number of downloads and a number of days per product, counted atomically so parallel requests cannot go over.
- **License keys.** `VND-XXXX-XXXX-XXXX-XXXX` keys from a no-lookalike alphabet, seat limits, optional expiry, and a CORS-enabled API to validate, activate and deactivate from your app.
- **Discount codes.** Percent or fixed amount, store-wide or per product, with start and end dates and a redemption cap.
- **Refunds that mean it.** Refund in the admin and Vendable refunds the payment on Stripe, revokes access and any license key, and corrects your revenue figures. Full refunds made in the Stripe dashboard do the same through the webhook.
- **A clean admin.** Revenue overview with a setup checklist, products with file upload, orders with search, filters, detail view and CSV export, discounts and license keys with activations.
- **Emails and webhooks.** A receipt with the access link and key, a "find my purchase" email, a sale alert for you, and signed `order.completed` / `order.refunded` webhooks for Zapier, Make, n8n or your CRM.

## How a purchase works

```mermaid
sequenceDiagram
    autonumber
    participant B as Buyer
    participant V as Vendable
    participant S as Stripe
    participant DB as Postgres
    B->>V: Buy now (email, optional code)
    V->>DB: Price the product, insert a pending order with a secret access token
    V->>S: Create Checkout Session (idempotency key = order id)
    S-->>B: Hosted payment page
    B->>S: Pays
    par Webhook
        S->>V: checkout.session.completed (signed)
        V->>V: Verify signature, check paid + order id + amount + currency
        V->>DB: Lock order, mark completed, count sale, issue key
    and Redirect
        S-->>B: /store/success?session_id=...
        V->>S: Read the session if the webhook is late
    end
    V-->>B: Receipt email with the access link
    B->>V: /download/:token (private page)
    V->>DB: Count the download atomically
    V-->>B: File, link or license key
```

1. **Quote.** The price comes from the database, never from the browser. A discount code is checked for product, dates, active switch and remaining uses.
2. **Order.** A pending order is written with a snapshot of the product name and price and a 256-bit access token.
3. **Checkout.** Stripe gets one line item at the order's exact amount, the order id in its metadata, and a one hour expiry. Free products and 100 % codes skip Stripe entirely.
4. **Fulfil.** Whichever arrives first, the webhook or the buyer on the success page, fulfils the order inside a transaction. Everything after the commit (email, alert, webhook) can fail without undoing the sale.
5. **Deliver.** The buyer's access page shows the download button, the link or the key, and how many downloads are left.

## Quick start

New to this? Follow the [step-by-step guide](docs/STEP_BY_STEP.md). It starts from an empty computer.

**Requirements:** Node.js 20 or newer and PostgreSQL 14 or newer (16 recommended). A Stripe account for paid products; free products work without one.

```bash
git clone https://github.com/Adnanali5454/vendable
cd vendable
npm install

# Postgres in Docker (or point DATABASE_URL at your own)
docker compose up -d db

cp .env.example .env
# Set ADMIN_PASSWORD and SESSION_SECRET:
#   openssl rand -base64 48   # SESSION_SECRET

npm run dev
```

Open http://localhost:3000/admin and sign in with `ADMIN_PASSWORD`. The store is at http://localhost:3000/store. Tables are created on first use, so there is no migration step.

**Everything in Docker:**

```bash
docker compose --profile full up --build
```

## Configuration

All settings are environment variables. `.env.example` documents each one.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | yes | | PostgreSQL connection string |
| `ADMIN_PASSWORD` | yes | | Password for `/admin` |
| `SESSION_SECRET` | yes | | 32+ random characters, signs the admin cookie |
| `NEXT_PUBLIC_APP_URL` | yes | `http://localhost:3000` | Public origin, used in Stripe return URLs and email links |
| `STRIPE_SECRET_KEY` | for paid products | | `sk_test_...` or `sk_live_...` |
| `STRIPE_WEBHOOK_SECRET` | for paid products | | `whsec_...` of your webhook endpoint |
| `NEXT_PUBLIC_STORE_NAME` | no | `Vendable` | Store name in the header, titles and emails |
| `NEXT_PUBLIC_ACCENT_COLOR` | no | `#4f46e5` | Button colour in emails (hex only) |
| `STORE_OWNER_EMAIL` | no | | Receives a "new sale" alert per order |
| `ORDER_PREFIX` | no | `ORD` | Order numbers look like `ORD-261216-7KQ2M` |
| `LICENSE_PREFIX` | no | `VND` | License keys look like `VND-7K2Q-M9XD-4TPA-HW3C` |
| `MAX_UPLOAD_MB` | no | `50` | Largest product file |
| `STORE_CURRENCY` | no | `usd` | Currency on the dashboard before the first sale |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | no | | Without `SMTP_HOST`, emails are logged instead of sent |
| `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | no | | Sender of receipts |
| `STORE_WEBHOOK_URL` | no | | One or more URLs (comma-separated) for outgoing webhooks |
| `STORE_WEBHOOK_SECRET` | no | | Signs outgoing webhooks |
| `CRON_SECRET` | no | | 16+ characters, protects `/api/cron/expire-orders` |
| `STRIPE_API_BASE` | no | `https://api.stripe.com` | Only for tests and mocks |
| `DATABASE_POOL_MAX` | no | `10` | Connection pool size |

## Connecting Stripe

1. Copy your secret key from **Developers → API keys** into `STRIPE_SECRET_KEY`. Use a test key (`sk_test_...`) until you are ready to sell. A restricted key works too, with write access to Checkout Sessions and Refunds.
2. In **Developers → Webhooks**, add an endpoint at `https://your-store.example/api/webhooks/stripe` and subscribe it to:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `charge.refunded`
3. Copy the endpoint's signing secret into `STRIPE_WEBHOOK_SECRET`.

**Local development:** install the Stripe CLI and run

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

It prints a `whsec_...` secret for `STRIPE_WEBHOOK_SECRET`. Pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

The admin overview has a setup checklist that shows which of these pieces are in place, and whether you are in test or live mode.

## Your first product in five minutes

1. **Admin → Products → New product.** Give it a name (the URL slug fills itself in), a tagline, a price and a description.
2. Pick a delivery type, then save. For a file product, upload the file on the product page.
3. Optionally turn on license keys and set seats and a validity period.
4. Set the status to **Active**. The checklist on the product tells you if anything still blocks sales.
5. Open `/store/<slug>`, buy it with a test card, and watch the order appear in **Orders**.

## Delivery types

| Type | What the buyer gets | Notes |
|---|---|---|
| **File** | A download button on their access page | Stored in Postgres as `BYTEA` with its SHA-256. Served with `Content-Disposition: attachment`, `nosniff` and `no-store`. |
| **Link** | An "Open" button that redirects to your URL | The URL is never shown on the store or sent to the browser before purchase. Good for Notion pages, course platforms, private repos or a Google Drive folder. |
| **License only** | Their license key | For software you distribute yourself. |

Any type can also issue a license key. Each order allows a number of downloads (or opens) within a number of days, both set per product. You can reset an order's allowance from the admin at any time.

## Discount codes

Create codes in **Admin → Discounts**.

- **Percent** (1 to 100) or **fixed amount** off, taken in the product's own currency.
- **Store-wide** or limited to **one product**.
- Optional **start** and **end** times, a **maximum number of uses** and an on/off switch.
- Codes are case-insensitive and stored in capitals.
- A code that would leave a total between zero and the card minimum (0.50) is refused with a clear message, because Stripe would reject the charge. A 100 % code makes the order free and skips Stripe.

Buyers apply a code in the buy box and see the new price before they pay. Each completed order using a code counts one use.

## License keys and the license API

When a product has license keys on, every completed order gets one key, which appears on the access page, in the receipt and in **Admin → License keys**. A key allows a number of **seats** (instances): a machine id, a domain, an install id, whatever your software sends. Activating the same instance twice uses one seat. Refunding the order or revoking the key stops it working everywhere.

Your software talks to three public endpoints. The license key is the credential, so no API key is needed. CORS is open, so this works from a browser extension or a web app too. Each IP gets 60 calls per 10 minutes.

```bash
# Is this key good? (instance is optional)
curl -X POST https://your-store.example/api/v1/licenses/validate \
  -H 'Content-Type: application/json' \
  -d '{"license_key":"VND-7K2Q-M9XD-4TPA-HW3C","instance":"laptop-ada"}'
# {"valid":true,"license":{"product":"Plugin Pro","status":"active","expires_at":null,"activations":1,"max_activations":3},"instance_active":true}

# Take a seat (label is optional, shown in the admin)
curl -X POST https://your-store.example/api/v1/licenses/activate \
  -H 'Content-Type: application/json' \
  -d '{"license_key":"VND-7K2Q-M9XD-4TPA-HW3C","instance":"laptop-ada","label":"Ada laptop"}'
# {"activated":true,"already_active":false,"license":{...}}
# 409 {"activated":false,"code":"limit_reached","error":"All 3 activations are in use. Deactivate one first."}

# Free a seat
curl -X POST https://your-store.example/api/v1/licenses/deactivate \
  -H 'Content-Type: application/json' \
  -d '{"license_key":"VND-7K2Q-M9XD-4TPA-HW3C","instance":"laptop-ada"}'
# {"deactivated":true}
```

An invalid key answers `200` with `valid: false` and one of these codes, so your app can show the right message:

| `code` | Meaning |
|---|---|
| `not_found` | No such key |
| `revoked` | You revoked it in the admin |
| `expired` | Its validity period ended |
| `refunded` | The order was refunded |

Keys are normalised before lookup (trimmed, upper-cased, spaces removed), so a key pasted from an email still matches. The API never returns the buyer's email. Seat limits are enforced inside a transaction with the key row locked, so two machines activating at the same moment cannot both take the last seat.

## Refunds

- **From the admin:** open an order and press **Refund**. Vendable asks Stripe to refund the payment (with an idempotency key, so a double click cannot refund twice), then marks the order refunded. For free orders the button is **Revoke access**.
- **From the Stripe dashboard:** a full refund sends `charge.refunded`, and Vendable does the same. Partial refunds are left alone, because only you know whether the buyer should keep access.

Either way, the access page and file links stop working, license keys answer `refunded`, revenue and sales counts are corrected, and an `order.refunded` webhook is sent.

## The buyer's side

- **Product page** `/store/<slug>`: price, compare-at price, features, description, what they get and the buy box.
- **Success page** `/store/success`: confirms the payment straight with Stripe if the webhook has not arrived yet, then moves on. While a delayed payment method is still processing it refreshes itself.
- **Access page** `/download/<token>`: the private page for one order, with the download or open button, the license key with a copy button and the remaining allowance. It is never indexed and never sent as a referrer.
- **Find my purchase** `/download/lost`: enter an email address and every access link for that address is emailed to it. The answer is always the same, so the page cannot be used to find out who bought what.

The description supports a small, safe subset of Markdown: paragraphs, `## headings`, `- bullet lists`, `**bold**` and `[links](https://...)`. No HTML is rendered, so a description cannot run script in a buyer's browser.

## Emails

| Email | When | To |
|---|---|---|
| Receipt | An order completes, or you press **Resend receipt** | Buyer |
| Your purchases | A buyer uses **Find my purchase** | That address |
| New sale | An order completes | `STORE_OWNER_EMAIL` |

Emails are plain, responsive HTML with a text version, your store name and your accent colour. Everything a buyer or admin typed is escaped. Without SMTP settings, emails are written to the server log, which is handy in development.

## Outgoing webhooks

Set `STORE_WEBHOOK_URL` to one or more URLs and Vendable posts JSON for every completed and refunded order:

```json
{
  "event": "order.completed",
  "sent_at": "2026-12-16T10:24:31.000Z",
  "data": {
    "order_id": "6f1c...",
    "order_number": "ORD-261216-7KQ2M",
    "product_id": "1a2b...",
    "product_name": "Starter Kit",
    "email": "buyer@example.com",
    "name": "Ada Buyer",
    "amount_cents": 3920,
    "discount_cents": 980,
    "discount_code": "LAUNCH20",
    "currency": "usd",
    "provider": "stripe",
    "license_key": "VND-7K2Q-M9XD-4TPA-HW3C"
  }
}
```

Headers: `X-Vendable-Event`, `X-Vendable-Timestamp` and, when `STORE_WEBHOOK_SECRET` is set, `X-Vendable-Signature: sha256=<hex HMAC-SHA256 of the raw body>`. Verify it in your receiver before trusting the payload. Deliveries time out after a few seconds and are not retried, so a slow receiver never delays a sale.

## Scheduled job

Abandoned checkouts stay `pending` until Stripe expires the session (one hour) and sends `checkout.session.expired`. As a safety net, call this once an hour to expire anything still pending after 24 hours:

```bash
curl -X POST https://your-store.example/api/cron/expire-orders -H "Authorization: Bearer $CRON_SECRET"
```

Any scheduler works: cron, a GitHub Action, your host's cron feature. Without `CRON_SECRET` (or with one shorter than 16 characters) the endpoint refuses every call.

## HTTP API reference

**Public**

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/store/products` | Active products, without delivery URLs or file details |
| `POST` | `/api/store/quote` | `{ product, code? }` → subtotal, discount and total |
| `POST` | `/api/store/checkout` | `{ product, email, name?, code? }` → `{ url, free }` |
| `POST` | `/api/store/access-links` | `{ email }` → emails access links (always the same answer) |
| `POST` | `/api/v1/licenses/{validate,activate,deactivate}` | License API (see above) |
| `POST` | `/api/webhooks/stripe` | Stripe events (signature required) |
| `GET/POST` | `/api/cron/expire-orders` | Scheduled job (bearer `CRON_SECRET`) |
| `GET` | `/download/:token/file` | Counted download or redirect for one order |

**Admin** (signed admin cookie)

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/admin/login` | Sign in |
| `GET` | `/api/admin/stats` | Revenue, month bars, top products, setup checklist, recent orders |
| `GET, POST` | `/api/admin/products` | List, create |
| `GET, PUT, DELETE` | `/api/admin/products/:id` | Read, update, delete (archives instead if it has orders) |
| `POST, DELETE` | `/api/admin/products/:id/file` | Upload (multipart `file`) or remove the product file |
| `GET` | `/api/admin/orders` | `?status&q&limit&offset`, or `&format=csv` |
| `GET` | `/api/admin/orders/:id` | One order with its access link |
| `POST` | `/api/admin/orders/:id/{refund,resend,reset-downloads}` | Order actions |
| `GET, POST` | `/api/admin/discounts` | List, create |
| `PATCH, DELETE` | `/api/admin/discounts/:id` | Turn on or off, delete |
| `GET` | `/api/admin/licenses` | `?q` by email or key |
| `GET, PATCH` | `/api/admin/licenses/:id` | Activations; `{ status: "active" | "revoked" }` |
| `DELETE` | `/api/admin/licenses/:id/activations/:aid` | Free one seat |

All request bodies are validated with strict schemas; unknown fields are rejected with a 400 that lists the problems.

## Data model

| Table | Holds |
|---|---|
| `products` | Name, slug, copy, price and compare-at price, currency, status, delivery type and URL, features, download rules, license rules, sales count and revenue |
| `product_files` | One file per product: name, type, size, SHA-256 and bytes |
| `discount_codes` | Code, kind, value, optional product, window, cap, uses, active switch |
| `orders` | Order number, product snapshot, buyer, amounts, code used, status, Stripe ids, access token, download allowance, timestamps |
| `license_keys` | One per order: key, seats, status, expiry |
| `license_activations` | One row per instance holding a seat, with label and last seen time |
| `stripe_events` | Ids of processed Stripe events, so redeliveries are ignored |

Amounts are integers in the currency's minor unit (cents), exactly like Stripe, and zero-decimal currencies such as JPY are handled. Tables and indexes are created idempotently on first use.

## Security

- **Prices come from the server.** The browser only sends a product slug, an email and a code.
- **Payments are verified twice.** Webhooks need a valid Stripe signature within a five minute window, compared in constant time, and the session must match the order's id, amount and currency before anything is delivered.
- **Access tokens are the credential.** 32 random bytes per order, only in the buyer's email and their own page. Pages that show them are `noindex` and send no referrer. Downloads count against a limit and an expiry.
- **Refunds revoke.** Access and keys stop working on refund, whichever side the refund came from.
- **No HTML from users.** Descriptions are rendered from a safe subset; emails escape every value. CSV exports neutralise spreadsheet formulas.
- **Rate limits** on quotes, checkouts, the license API and "find my purchase", which also never reveals whether an address has orders.
- **Single admin.** The admin has one password-protected owner, behind a signed HTTP-only cookie. Put it behind your own SSO or VPN if several people need access.

See [SECURITY.md](SECURITY.md) to report a vulnerability.

## Testing

```bash
npm run typecheck
npm test                                  # unit tests
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/vendable_test npm test   # plus integration
```

- **68 unit tests** cover money and zero-decimal currencies, discount maths and rules, Stripe signature checks (rotation, replay, tampering), the checkout form, payment matching, access rules, order numbers and tokens, license key format and states, product validation, receipt rendering and escaping, the safe description renderer and outgoing webhooks.
- **12 integration tests** run the whole lifecycle against a real Postgres and an in-process fake Stripe: quotes, paid checkout through the webhook, duplicate and replayed events, tampered amounts, the late-webhook path on the success page, Stripe failures, free and 100 % orders, redemption caps, parallel downloads against the limit, license seats under concurrency, admin and dashboard refunds, the webhook route's signature checks and abandoned checkouts.

Integration tests are skipped when `TEST_DATABASE_URL` is not set. No test talks to Stripe or sends email.

## Deployment

Vendable is a standard Next.js app with one Postgres database.

- **Docker:** the included `Dockerfile` builds a standalone image. Run it with the environment variables above behind any HTTPS reverse proxy.
- **Platforms:** any Node host (Railway, Render, Fly.io, a VM) or a serverless host with Postgres.
- **Set `NEXT_PUBLIC_APP_URL`** to the public origin before taking real payments: Stripe return URLs and receipt links are built from it.
- **Uploads:** if a reverse proxy sits in front, allow request bodies up to `MAX_UPLOAD_MB`.
- **Backups:** back up the database. It holds your orders, keys and product files.
- **Going live:** swap the test key and webhook secret for live ones, and create the webhook endpoint again in live mode.

## Project layout

```text
app/
  store/                  Storefront: list, product page, success page
  download/               Private access page, counted file route, "find my purchase"
  admin/                  Overview, products, orders, discounts, licenses, sign-in
  api/store/              Public quote, checkout and access-link endpoints
  api/v1/licenses/        Public license API
  api/webhooks/stripe/    Stripe webhook receiver
  api/admin/              Admin JSON API (cookie auth)
lib/
  stripe.ts               Stripe over fetch: sessions, refunds, signatures
  stripe-events.ts        Idempotent event handling
  orders.ts               Quote, checkout, fulfilment, refunds, access, stats
  licenses.ts             Keys, states, activation with row locks
  discounts.ts            Codes and their rules
  products.ts             Products, validation, files
  emails.ts               Receipt, access links, sale alert
  money.ts                Minor units, formatting, discount maths
  webhooks.ts             Signed outgoing webhooks
  schema.ts               Tables and indexes, created on first use
components/
  store/                  Buy box, description renderer, copy button, lost-link form
  app/                    Admin components
tests/                    Unit tests and Postgres integration tests with a fake Stripe
```

## Known limits

- One product per order. There is no cart yet.
- Stripe only. Other providers can be added next to `lib/stripe.ts`.
- Prices are tax-inclusive as entered. Stripe Tax is not wired in.
- A discount's use count is checked at checkout and counted at payment, so several buyers paying at the same moment with the last use of a capped code can all succeed.
- Files live in Postgres, which is simple and backed up with everything else, but not meant for multi-gigabyte files. Use the link delivery type for those.
- One admin account.

## Roadmap

- Cart and bundles
- Pay-what-you-want prices
- Stripe Tax and invoices
- Object storage (S3-compatible) for large files
- Signed, versioned downloads for software updates
- A small JavaScript client for the license API

## Contributing

Issues and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first, keep `npm run typecheck` and `npm test` green, and add a test with every change.

## License and credit

Released under the [MIT License](LICENSE). Copyright © 2026 **Syed Ali Adnan**. You are free to use, modify and distribute this software, including commercially. If you use Vendable or build on it, please credit **Syed Ali Adnan** with a link to [github.com/Adnanali5454](https://github.com/Adnanali5454) and keep the copyright notice in copies of the code.
