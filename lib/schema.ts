import { sql } from "@/lib/db"

/** Idempotent schema. Every statement must be safe to run on every boot. */
export async function initializeSchema(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS products (
      id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name                    TEXT NOT NULL,
      slug                    TEXT NOT NULL UNIQUE,
      tagline                 TEXT NOT NULL DEFAULT '',
      description             TEXT NOT NULL DEFAULT '',
      price_cents             INTEGER NOT NULL DEFAULT 0 CHECK (price_cents >= 0),
      compare_at_cents        INTEGER CHECK (compare_at_cents IS NULL OR compare_at_cents >= 0),
      currency                TEXT NOT NULL DEFAULT 'usd',
      status                  TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
      delivery                TEXT NOT NULL DEFAULT 'file' CHECK (delivery IN ('file', 'url', 'license')),
      external_url            TEXT,
      thumbnail_url           TEXT,
      features                JSONB NOT NULL DEFAULT '[]',
      download_limit          INTEGER NOT NULL DEFAULT 5 CHECK (download_limit > 0),
      download_days           INTEGER NOT NULL DEFAULT 30 CHECK (download_days > 0),
      license_enabled         BOOLEAN NOT NULL DEFAULT FALSE,
      license_max_activations INTEGER NOT NULL DEFAULT 3 CHECK (license_max_activations > 0),
      license_days            INTEGER CHECK (license_days IS NULL OR license_days > 0),
      sort_order              INTEGER NOT NULL DEFAULT 0,
      sales_count             INTEGER NOT NULL DEFAULT 0,
      revenue_cents           BIGINT NOT NULL DEFAULT 0,
      created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_products_status ON products(status, sort_order)`

  await sql`
    CREATE TABLE IF NOT EXISTS product_files (
      product_id   UUID PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
      file_name    TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes   INTEGER NOT NULL,
      sha256       TEXT NOT NULL,
      data         BYTEA NOT NULL,
      uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS discount_codes (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code            TEXT NOT NULL UNIQUE,
      kind            TEXT NOT NULL CHECK (kind IN ('percent', 'amount')),
      value           INTEGER NOT NULL CHECK (value > 0),
      product_id      UUID REFERENCES products(id) ON DELETE CASCADE,
      max_redemptions INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
      redemptions     INTEGER NOT NULL DEFAULT 0,
      starts_at       TIMESTAMPTZ,
      expires_at      TIMESTAMPTZ,
      active          BOOLEAN NOT NULL DEFAULT TRUE,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS orders (
      id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_number        TEXT NOT NULL UNIQUE,
      product_id          UUID REFERENCES products(id) ON DELETE SET NULL,
      product_name        TEXT NOT NULL,
      customer_email      TEXT NOT NULL,
      customer_name       TEXT,
      subtotal_cents      INTEGER NOT NULL,
      discount_cents      INTEGER NOT NULL DEFAULT 0,
      amount_cents        INTEGER NOT NULL,
      currency            TEXT NOT NULL,
      discount_code_id    UUID REFERENCES discount_codes(id) ON DELETE SET NULL,
      discount_code       TEXT,
      status              TEXT NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'completed', 'refunded', 'expired')),
      provider            TEXT NOT NULL CHECK (provider IN ('stripe', 'free')),
      stripe_session_id   TEXT UNIQUE,
      payment_intent_id   TEXT,
      download_token      TEXT NOT NULL UNIQUE,
      download_count      INTEGER NOT NULL DEFAULT 0,
      download_limit      INTEGER NOT NULL,
      download_expires_at TIMESTAMPTZ,
      receipt_sent_at     TIMESTAMPTZ,
      completed_at        TIMESTAMPTZ,
      refunded_at         TIMESTAMPTZ,
      created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at DESC)`
  await sql`CREATE INDEX IF NOT EXISTS idx_orders_email ON orders(lower(customer_email))`
  await sql`CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders(payment_intent_id)`

  await sql`
    CREATE TABLE IF NOT EXISTS license_keys (
      id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      order_id        UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      product_id      UUID REFERENCES products(id) ON DELETE SET NULL,
      license_key     TEXT NOT NULL UNIQUE,
      customer_email  TEXT NOT NULL,
      max_activations INTEGER NOT NULL,
      status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
      expires_at      TIMESTAMPTZ,
      created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_license_one_per_order ON license_keys(order_id)`

  await sql`
    CREATE TABLE IF NOT EXISTS license_activations (
      id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      license_id   UUID NOT NULL REFERENCES license_keys(id) ON DELETE CASCADE,
      instance     TEXT NOT NULL,
      label        TEXT,
      created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (license_id, instance)
    )
  `

  await sql`
    CREATE TABLE IF NOT EXISTS stripe_events (
      id          TEXT PRIMARY KEY,
      type        TEXT NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `
}
