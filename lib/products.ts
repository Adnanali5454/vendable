import crypto from "crypto"
import { z } from "zod"
import { sql } from "@/lib/db"
import { isCurrency } from "@/lib/money"

export type ProductStatus = "draft" | "active" | "archived"
export type Delivery = "file" | "url" | "license"

export interface Product {
  id: string
  name: string
  slug: string
  tagline: string
  description: string
  price_cents: number
  compare_at_cents: number | null
  currency: string
  status: ProductStatus
  delivery: Delivery
  external_url: string | null
  thumbnail_url: string | null
  features: string[]
  download_limit: number
  download_days: number
  license_enabled: boolean
  license_max_activations: number
  license_days: number | null
  sort_order: number
  sales_count: number
  revenue_cents: number
  created_at: string
  updated_at: string
  file?: { file_name: string; size_bytes: number; content_type: string; uploaded_at: string } | null
}

export const MAX_FILE_BYTES = Number(process.env.MAX_UPLOAD_MB || 50) * 1024 * 1024

const httpUrl = z
  .string()
  .trim()
  .max(2000)
  .refine((u) => /^https?:\/\//i.test(u), "Must start with http:// or https://")

export const ProductInput = z
  .object({
    name: z.string().trim().min(1).max(200),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/, "Lowercase letters, digits and dashes"),
    tagline: z.string().trim().max(300).default(""),
    description: z.string().max(20000).default(""),
    price_cents: z.number().int().min(0).max(100_000_000),
    compare_at_cents: z.number().int().min(0).max(100_000_000).nullable().default(null),
    currency: z.string().trim().toLowerCase().refine(isCurrency, "3-letter ISO currency code").default("usd"),
    status: z.enum(["draft", "active", "archived"]).default("draft"),
    delivery: z.enum(["file", "url", "license"]).default("file"),
    external_url: httpUrl.nullable().default(null),
    thumbnail_url: httpUrl.nullable().default(null),
    features: z.array(z.string().trim().min(1).max(200)).max(30).default([]),
    download_limit: z.number().int().min(1).max(1000).default(5),
    download_days: z.number().int().min(1).max(3650).default(30),
    license_enabled: z.boolean().default(false),
    license_max_activations: z.number().int().min(1).max(10000).default(3),
    license_days: z.number().int().min(1).max(36500).nullable().default(null),
    sort_order: z.number().int().min(-10000).max(10000).default(0),
  })
  .strict()

export type ProductInput = z.infer<typeof ProductInput>

/** Rules that span fields. Returns a message, or null when the product is consistent. */
export function productProblems(p: ProductInput): string | null {
  if (p.delivery === "url" && !p.external_url) return "A product delivered by link needs a URL."
  if (p.delivery === "license" && !p.license_enabled) return "A license-only product must issue license keys."
  if (p.compare_at_cents !== null && p.compare_at_cents <= p.price_cents)
    return "The compare-at price must be higher than the price."
  return null
}

/** What stops an active product from being bought. Empty when it can be sold. */
export function readinessIssues(p: Pick<Product, "delivery" | "external_url" | "license_enabled">, hasFile: boolean): string[] {
  const issues: string[] = []
  if (p.delivery === "file" && !hasFile) issues.push("Upload the file buyers will download.")
  if (p.delivery === "url" && !p.external_url) issues.push("Add the link buyers receive.")
  if (p.delivery === "license" && !p.license_enabled) issues.push("Turn on license keys.")
  return issues
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 100)
      .replace(/-+$/g, "") || "product"
  )
}

function normalize(row: any): Product {
  return {
    ...row,
    revenue_cents: Number(row.revenue_cents),
    features: Array.isArray(row.features) ? row.features : [],
    file: row.file_name
      ? { file_name: row.file_name, size_bytes: row.size_bytes, content_type: row.content_type, uploaded_at: row.uploaded_at }
      : null,
  }
}

const SELECT_PRODUCT = `
  SELECT p.*, f.file_name, f.size_bytes, f.content_type, f.uploaded_at
  FROM products p LEFT JOIN product_files f ON f.product_id = p.id`

export async function listProducts(opts: { status?: ProductStatus | "all" } = {}): Promise<Product[]> {
  const status = opts.status && opts.status !== "all" ? opts.status : null
  const rows = await sql.query(
    `${SELECT_PRODUCT} WHERE ($1::text IS NULL OR p.status = $1) ORDER BY p.sort_order, p.created_at DESC`,
    [status],
  )
  return rows.map(normalize)
}

export async function getProduct(idOrSlug: string): Promise<Product | null> {
  const isId = /^[0-9a-f-]{36}$/i.test(idOrSlug)
  const rows = await sql.query(`${SELECT_PRODUCT} WHERE ${isId ? "p.id = $1::uuid" : "p.slug = $1"}`, [idOrSlug])
  return rows[0] ? normalize(rows[0]) : null
}

export class SlugTakenError extends Error {
  constructor() {
    super("Another product already uses this slug.")
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "23505"
}

export async function createProduct(input: ProductInput): Promise<Product> {
  try {
    const rows = await sql`
      INSERT INTO products (name, slug, tagline, description, price_cents, compare_at_cents, currency, status, delivery,
        external_url, thumbnail_url, features, download_limit, download_days, license_enabled, license_max_activations,
        license_days, sort_order)
      VALUES (${input.name}, ${input.slug}, ${input.tagline}, ${input.description}, ${input.price_cents},
        ${input.compare_at_cents}, ${input.currency}, ${input.status}, ${input.delivery}, ${input.external_url},
        ${input.thumbnail_url}, ${JSON.stringify(input.features)}::jsonb, ${input.download_limit}, ${input.download_days},
        ${input.license_enabled}, ${input.license_max_activations}, ${input.license_days}, ${input.sort_order})
      RETURNING id`
    return (await getProduct(rows[0].id))!
  } catch (err) {
    if (isUniqueViolation(err)) throw new SlugTakenError()
    throw err
  }
}

export async function updateProduct(id: string, input: ProductInput): Promise<Product | null> {
  try {
    const rows = await sql`
      UPDATE products SET
        name = ${input.name}, slug = ${input.slug}, tagline = ${input.tagline}, description = ${input.description},
        price_cents = ${input.price_cents}, compare_at_cents = ${input.compare_at_cents}, currency = ${input.currency},
        status = ${input.status}, delivery = ${input.delivery}, external_url = ${input.external_url},
        thumbnail_url = ${input.thumbnail_url}, features = ${JSON.stringify(input.features)}::jsonb,
        download_limit = ${input.download_limit}, download_days = ${input.download_days},
        license_enabled = ${input.license_enabled}, license_max_activations = ${input.license_max_activations},
        license_days = ${input.license_days}, sort_order = ${input.sort_order}, updated_at = NOW()
      WHERE id = ${id}
      RETURNING id`
    return rows[0] ? getProduct(id) : null
  } catch (err) {
    if (isUniqueViolation(err)) throw new SlugTakenError()
    throw err
  }
}

/** Products with orders are archived instead of deleted, so order history stays intact. */
export async function deleteProduct(id: string): Promise<"deleted" | "archived" | "missing"> {
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM orders WHERE product_id = ${id}`
  if (n > 0) {
    const rows = await sql`UPDATE products SET status = 'archived', updated_at = NOW() WHERE id = ${id} RETURNING id`
    return rows[0] ? "archived" : "missing"
  }
  const rows = await sql`DELETE FROM products WHERE id = ${id} RETURNING id`
  return rows[0] ? "deleted" : "missing"
}

export async function saveProductFile(productId: string, file: { name: string; type: string; data: Buffer }) {
  const sha256 = crypto.createHash("sha256").update(file.data).digest("hex")
  const name = file.name.replace(/[\r\n"\\/]/g, "_").slice(0, 200) || "download"
  await sql`
    INSERT INTO product_files (product_id, file_name, content_type, size_bytes, sha256, data)
    VALUES (${productId}, ${name}, ${file.type || "application/octet-stream"}, ${file.data.length}, ${sha256}, ${file.data})
    ON CONFLICT (product_id) DO UPDATE SET file_name = EXCLUDED.file_name, content_type = EXCLUDED.content_type,
      size_bytes = EXCLUDED.size_bytes, sha256 = EXCLUDED.sha256, data = EXCLUDED.data, uploaded_at = NOW()`
  await sql`UPDATE products SET updated_at = NOW() WHERE id = ${productId}`
}

export async function removeProductFile(productId: string): Promise<boolean> {
  const rows = await sql`DELETE FROM product_files WHERE product_id = ${productId} RETURNING product_id`
  return rows.length > 0
}

export async function readProductFile(productId: string): Promise<{ file_name: string; content_type: string; data: Buffer } | null> {
  const rows = await sql`SELECT file_name, content_type, data FROM product_files WHERE product_id = ${productId}`
  return rows[0] || null
}
