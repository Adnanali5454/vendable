import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { getStats } from "@/lib/orders"
import { isMailConfigured } from "@/lib/mailer"
import { sql } from "@/lib/db"

export const dynamic = "force-dynamic"

export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    const stats = await getStats()
    const [{ active, sellable }] = await sql`
      SELECT COUNT(*) FILTER (WHERE status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE status = 'active' AND (delivery <> 'file' OR EXISTS (SELECT 1 FROM product_files f WHERE f.product_id = products.id)))::int AS sellable
      FROM products`
    const recent = await sql`SELECT id, order_number, product_name, customer_email, amount_cents, currency, status, created_at
      FROM orders WHERE status <> 'expired' ORDER BY created_at DESC LIMIT 8`
    const setup = {
      stripe_key: Boolean(process.env.STRIPE_SECRET_KEY),
      stripe_live: (process.env.STRIPE_SECRET_KEY || "").startsWith("sk_live_") || (process.env.STRIPE_SECRET_KEY || "").startsWith("rk_live_"),
      stripe_webhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      smtp: isMailConfigured(),
      public_url: Boolean(process.env.NEXT_PUBLIC_APP_URL) && !/localhost|127\.0\.0\.1/.test(process.env.NEXT_PUBLIC_APP_URL || ""),
      active_products: active,
      sellable_products: sellable,
    }
    return NextResponse.json({ ...stats, recent, setup })
  } catch (err) {
    return serverError(err, { tag: "admin-stats" })
  }
}
