import { z } from "zod"
import { sql } from "@/lib/db"

export interface DiscountCode {
  id: string
  code: string
  kind: "percent" | "amount"
  value: number
  product_id: string | null
  product_name?: string | null
  max_redemptions: number | null
  redemptions: number
  starts_at: string | null
  expires_at: string | null
  active: boolean
  created_at: string
}

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase()
}

export const DiscountInput = z
  .object({
    code: z
      .string()
      .trim()
      .transform(normalizeCode)
      .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]{1,39}$/, "2-40 letters, digits, dashes or underscores")),
    kind: z.enum(["percent", "amount"]),
    value: z.number().int().min(1).max(100_000_000),
    product_id: z.uuid().nullable().default(null),
    max_redemptions: z.number().int().min(1).max(1_000_000).nullable().default(null),
    starts_at: z.iso.datetime({ offset: true }).nullable().default(null),
    expires_at: z.iso.datetime({ offset: true }).nullable().default(null),
    active: z.boolean().default(true),
  })
  .strict()
  .refine((d) => d.kind !== "percent" || d.value <= 100, { message: "A percentage is at most 100", path: ["value"] })
  .refine((d) => !d.starts_at || !d.expires_at || new Date(d.starts_at) < new Date(d.expires_at), {
    message: "The code must start before it expires",
    path: ["expires_at"],
  })

export type DiscountInput = z.infer<typeof DiscountInput>

export type DiscountCheck = { ok: true; code: DiscountCode } | { ok: false; reason: string }

/** Whether a stored code can be used for a product right now. Pure, so it is unit tested. */
export function checkDiscount(code: DiscountCode | null, productId: string, now = new Date()): DiscountCheck {
  if (!code || !code.active) return { ok: false, reason: "This code is not valid." }
  if (code.product_id && code.product_id !== productId) return { ok: false, reason: "This code does not apply to this product." }
  if (code.starts_at && new Date(code.starts_at) > now) return { ok: false, reason: "This code is not active yet." }
  if (code.expires_at && new Date(code.expires_at) <= now) return { ok: false, reason: "This code has expired." }
  if (code.max_redemptions !== null && code.redemptions >= code.max_redemptions)
    return { ok: false, reason: "This code has been used up." }
  return { ok: true, code }
}

export async function findDiscount(code: string): Promise<DiscountCode | null> {
  const rows = await sql`SELECT * FROM discount_codes WHERE code = ${normalizeCode(code)}`
  return rows[0] || null
}

export async function listDiscounts(): Promise<DiscountCode[]> {
  return sql`
    SELECT d.*, p.name AS product_name FROM discount_codes d
    LEFT JOIN products p ON p.id = d.product_id
    ORDER BY d.created_at DESC`
}

export class CodeTakenError extends Error {
  constructor() {
    super("A discount code with this name already exists.")
  }
}

export async function createDiscount(input: DiscountInput): Promise<DiscountCode> {
  try {
    const rows = await sql`
      INSERT INTO discount_codes (code, kind, value, product_id, max_redemptions, starts_at, expires_at, active)
      VALUES (${input.code}, ${input.kind}, ${input.value}, ${input.product_id}, ${input.max_redemptions},
        ${input.starts_at}, ${input.expires_at}, ${input.active})
      RETURNING *`
    return rows[0]
  } catch (err) {
    if ((err as { code?: string })?.code === "23505") throw new CodeTakenError()
    throw err
  }
}

export async function setDiscountActive(id: string, active: boolean): Promise<DiscountCode | null> {
  const rows = await sql`UPDATE discount_codes SET active = ${active} WHERE id = ${id} RETURNING *`
  return rows[0] || null
}

export async function deleteDiscount(id: string): Promise<boolean> {
  const rows = await sql`DELETE FROM discount_codes WHERE id = ${id} RETURNING id`
  return rows.length > 0
}
