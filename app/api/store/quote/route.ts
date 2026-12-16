import { NextResponse } from "next/server"
import { z } from "zod"
import { serverError } from "@/lib/api-response"
import { parseBody } from "@/lib/http"
import { CheckoutError, quote } from "@/lib/orders"
import { getClientIp, rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

const Body = z.object({ product: z.string().trim().min(1).max(200), code: z.string().trim().max(40).optional().nullable() })

/** POST /api/store/quote: price a product with an optional discount code, before checkout. */
export async function POST(request: Request) {
  const limit = await rateLimit(`quote:${getClientIp(request)}`, 30, 10 * 60 * 1000)
  if (!limit.success) return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 })
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  try {
    const q = await quote(body.data.product, body.data.code)
    return NextResponse.json({
      subtotal_cents: q.subtotal,
      discount_cents: q.discount,
      total_cents: q.total,
      currency: q.product.currency,
      code: q.code?.code ?? null,
    })
  } catch (err) {
    if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status })
    return serverError(err, { tag: "store-quote" })
  }
}
