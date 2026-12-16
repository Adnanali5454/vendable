import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isUuid } from "@/lib/http"
import { CheckoutError, getOrder, refundOrder, resendReceipt, resetDownloads } from "@/lib/orders"
import { StripeError } from "@/lib/stripe"

export const dynamic = "force-dynamic"

/** POST /api/admin/orders/:id/refund | resend | reset-downloads */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; action: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id, action } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    if (action === "refund") {
      const order = await refundOrder(id)
      return NextResponse.json({ ok: true, status: order.status })
    }
    if (action === "resend") {
      const sent = await resendReceipt(id)
      return sent ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Only completed orders have a receipt." }, { status: 409 })
    }
    if (action === "reset-downloads") {
      const order = await resetDownloads(id)
      return order ? NextResponse.json({ ok: true, download_expires_at: order.download_expires_at }) : NextResponse.json({ error: "Only completed orders can be reset." }, { status: 409 })
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 404 })
  } catch (err) {
    if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status })
    if (err instanceof StripeError) return NextResponse.json({ error: `Stripe: ${err.message}` }, { status: 502 })
    if (!(await getOrder(id))) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return serverError(err, { tag: `admin-order-${action}` })
  }
}
