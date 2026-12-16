import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { listOrders } from "@/lib/orders"
import { validateInt } from "@/lib/validation"

export const dynamic = "force-dynamic"

/** GET /api/admin/orders?status=completed&q=alice&limit=50&offset=0 (add format=csv for a CSV export) */
export async function GET(request: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  const u = new URL(request.url)
  try {
    const csv = u.searchParams.get("format") === "csv"
    const { orders, total } = await listOrders({
      status: u.searchParams.get("status") || undefined,
      q: u.searchParams.get("q") || undefined,
      limit: csv ? 200 : validateInt(u.searchParams.get("limit"), 50, 1, 200),
      offset: validateInt(u.searchParams.get("offset"), 0, 0, 1_000_000),
    })
    if (!csv) return NextResponse.json({ orders: orders.map(({ download_token, ...o }) => o), total })
    const cols = ["order_number", "created_at", "status", "customer_email", "customer_name", "product_name", "subtotal_cents", "discount_cents", "amount_cents", "currency", "discount_code", "provider"] as const
    const cell = (v: unknown) => {
      let s = v == null ? "" : v instanceof Date ? v.toISOString() : String(v)
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s // keep spreadsheets from running formulas
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const lines = [cols.join(","), ...orders.map((o: any) => cols.map((c) => cell(o[c])).join(","))]
    return new Response(lines.join("\n"), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="orders.csv"' },
    })
  } catch (err) {
    return serverError(err, { tag: "admin-orders" })
  }
}
