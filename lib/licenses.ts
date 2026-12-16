import crypto from "crypto"
import { sql } from "@/lib/db"

/**
 * License keys for software and templates.
 *
 * A key looks like `VND-7K2Q-M9XD-4TPA-HW3C` (prefix configurable with LICENSE_PREFIX). Each key
 * allows `max_activations` distinct instances (a machine id, a domain, an install id: whatever your
 * software sends). Activating the same instance twice does not use a second seat, and an instance
 * can be deactivated to free its seat.
 */

// Crockford-style alphabet: no 0/O or 1/I/L confusion when keys are typed by hand.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

export function licensePrefix(): string {
  const p = (process.env.LICENSE_PREFIX || "VND").toUpperCase().replace(/[^A-Z0-9]/g, "")
  return p.slice(0, 8) || "VND"
}

export function generateLicenseKey(prefix = licensePrefix()): string {
  const groups: string[] = []
  for (let g = 0; g < 4; g++) {
    let s = ""
    for (let i = 0; i < 4; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)]
    groups.push(s)
  }
  return `${prefix}-${groups.join("-")}`
}

/** Trim, uppercase and drop spaces so keys pasted from email still match. */
export function normalizeLicenseKey(key: string): string {
  return key.trim().toUpperCase().replace(/\s+/g, "")
}

export function normalizeInstance(instance: unknown): string | null {
  if (typeof instance !== "string") return null
  const s = instance.trim()
  return s.length >= 1 && s.length <= 200 ? s : null
}

export interface LicenseRow {
  id: string
  order_id: string
  product_id: string | null
  product_name: string | null
  license_key: string
  customer_email: string
  max_activations: number
  status: "active" | "revoked"
  expires_at: string | null
  created_at: string
  activations: number
  order_status?: string
}

export type LicenseState =
  | { valid: true; license: LicenseRow }
  | { valid: false; code: "not_found" | "revoked" | "expired" | "refunded"; message: string }

const MESSAGES = {
  not_found: "License key not found.",
  revoked: "This license key has been revoked.",
  expired: "This license key has expired.",
  refunded: "The order for this license key was refunded.",
} as const

/** Decide a key's state from its row. Pure, so it is unit tested. */
export function licenseState(row: LicenseRow | null, now = new Date()): LicenseState {
  if (!row) return { valid: false, code: "not_found", message: MESSAGES.not_found }
  if (row.order_status === "refunded") return { valid: false, code: "refunded", message: MESSAGES.refunded }
  if (row.status !== "active") return { valid: false, code: "revoked", message: MESSAGES.revoked }
  if (row.expires_at && new Date(row.expires_at) <= now) return { valid: false, code: "expired", message: MESSAGES.expired }
  return { valid: true, license: row }
}

async function loadLicense(key: string, executor: typeof sql | any = sql): Promise<LicenseRow | null> {
  const rows = await executor`
    SELECT l.*, p.name AS product_name, o.status AS order_status,
      (SELECT COUNT(*)::int FROM license_activations a WHERE a.license_id = l.id) AS activations
    FROM license_keys l
    LEFT JOIN products p ON p.id = l.product_id
    LEFT JOIN orders o ON o.id = l.order_id
    WHERE l.license_key = ${normalizeLicenseKey(key)}`
  return rows[0] || null
}

/** Public view of a license: never the customer's email. */
export function publicLicense(l: LicenseRow) {
  return {
    product: l.product_name,
    status: l.status,
    expires_at: l.expires_at,
    activations: l.activations,
    max_activations: l.max_activations,
  }
}

export async function validateLicense(key: string, instance?: string | null) {
  const state = licenseState(await loadLicense(key))
  if (!state.valid) return state
  let instanceActive: boolean | undefined
  if (instance) {
    const rows = await sql`SELECT id FROM license_activations WHERE license_id = ${state.license.id} AND instance = ${instance}`
    instanceActive = rows.length > 0
    if (instanceActive) await sql`UPDATE license_activations SET last_seen_at = NOW() WHERE id = ${rows[0].id}`
  }
  return { ...state, instanceActive }
}

export type ActivateResult =
  | { ok: true; already: boolean; license: LicenseRow }
  | { ok: false; code: string; message: string }

/**
 * Take a seat for an instance. Runs in a transaction with the key row locked, so two machines
 * activating at once cannot both take the last seat.
 */
export async function activateLicense(key: string, instance: string, label?: string | null): Promise<ActivateResult> {
  return sql.transaction(async (tx) => {
    const locked = await tx`SELECT id FROM license_keys WHERE license_key = ${normalizeLicenseKey(key)} FOR UPDATE`
    const state = licenseState(locked[0] ? await loadLicense(key, tx) : null)
    if (!state.valid) return { ok: false, code: state.code, message: state.message }
    const license = state.license
    const existing = await tx`SELECT id FROM license_activations WHERE license_id = ${license.id} AND instance = ${instance}`
    if (existing[0]) {
      await tx`UPDATE license_activations SET last_seen_at = NOW() WHERE id = ${existing[0].id}`
      return { ok: true, already: true, license }
    }
    if (license.activations >= license.max_activations) {
      return {
        ok: false,
        code: "limit_reached",
        message: `All ${license.max_activations} activations are in use. Deactivate one first.`,
      }
    }
    await tx`
      INSERT INTO license_activations (license_id, instance, label)
      VALUES (${license.id}, ${instance}, ${label ? String(label).slice(0, 200) : null})`
    return { ok: true, already: false, license: { ...license, activations: license.activations + 1 } }
  })
}

export async function deactivateLicense(key: string, instance: string): Promise<{ ok: boolean; message?: string }> {
  const license = await loadLicense(key)
  if (!license) return { ok: false, message: MESSAGES.not_found }
  const rows = await sql`DELETE FROM license_activations WHERE license_id = ${license.id} AND instance = ${instance} RETURNING id`
  return rows.length > 0 ? { ok: true } : { ok: false, message: "This instance is not activated." }
}

/** Issue the key for a fulfilled order (idempotent: one key per order). */
export async function issueLicenseForOrder(
  tx: any,
  order: { id: string; product_id: string | null; customer_email: string },
  product: { license_max_activations: number; license_days: number | null },
): Promise<string> {
  const existing = await tx`SELECT license_key FROM license_keys WHERE order_id = ${order.id}`
  if (existing[0]) return existing[0].license_key
  const expires = product.license_days ? new Date(Date.now() + product.license_days * 86_400_000).toISOString() : null
  for (let attempt = 0; attempt < 5; attempt++) {
    const key = generateLicenseKey()
    const rows = await tx`
      INSERT INTO license_keys (order_id, product_id, license_key, customer_email, max_activations, expires_at)
      VALUES (${order.id}, ${order.product_id}, ${key}, ${order.customer_email}, ${product.license_max_activations}, ${expires})
      ON CONFLICT (license_key) DO NOTHING
      RETURNING license_key`
    if (rows[0]) return rows[0].license_key
  }
  throw new Error("Could not generate a unique license key")
}

export async function listLicenses(opts: { q?: string; limit?: number } = {}): Promise<LicenseRow[]> {
  const q = opts.q?.trim() ? `%${opts.q.trim().toLowerCase()}%` : null
  return sql`
    SELECT l.*, p.name AS product_name, o.status AS order_status, o.order_number,
      (SELECT COUNT(*)::int FROM license_activations a WHERE a.license_id = l.id) AS activations
    FROM license_keys l
    LEFT JOIN products p ON p.id = l.product_id
    LEFT JOIN orders o ON o.id = l.order_id
    WHERE (${q}::text IS NULL OR lower(l.customer_email) LIKE ${q} OR lower(l.license_key) LIKE ${q})
    ORDER BY l.created_at DESC
    LIMIT ${Math.min(opts.limit ?? 200, 500)}`
}

export async function getLicenseActivations(licenseId: string) {
  return sql`SELECT id, instance, label, created_at, last_seen_at FROM license_activations
    WHERE license_id = ${licenseId} ORDER BY created_at`
}

export async function setLicenseStatus(id: string, status: "active" | "revoked") {
  const rows = await sql`UPDATE license_keys SET status = ${status} WHERE id = ${id} RETURNING id`
  return rows.length > 0
}

export async function removeActivation(licenseId: string, activationId: string) {
  const rows = await sql`DELETE FROM license_activations WHERE id = ${activationId} AND license_id = ${licenseId} RETURNING id`
  return rows.length > 0
}
