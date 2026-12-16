import { NextResponse } from "next/server"
import { z } from "zod"
import { serverError } from "@/lib/api-response"
import { Email, parseBody } from "@/lib/http"
import { CheckoutError, startCheckout } from "@/lib/orders"
import { getClientIp, rateLimit } from "@/lib/rate-limit"
import { StripeError } from "@/lib/stripe"

export const dynamic = "force-dynamic"

const Body = z.object({
  product: z.string().trim().min(1).max(200),
  email: Email,
  name: z.string().trim().max(200).optional().nullable(),
  code: z.string().trim().max(40).optional().nullable(),
})

/** POST /api/store/checkout: create the order and return where to send the buyer (Stripe, or the success page for free orders). */
export async function POST(request: Request) {
  const limit = await rateLimit(`checkout:${getClientIp(request)}`, 20, 60 * 60 * 1000)
  if (!limit.success) return NextResponse.json({ error: "Too many checkouts from this network. Try again later." }, { status: 429 })
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  try {
    const result = await startCheckout(body.data)
    return NextResponse.json({ url: result.url, free: result.free })
  } catch (err) {
    if (err instanceof CheckoutError) return NextResponse.json({ error: err.message }, { status: err.status })
    if (err instanceof StripeError) return serverError(err, { tag: "checkout-stripe", status: 502, publicMessage: "The payment provider could not start checkout. Please try again." })
    return serverError(err, { tag: "checkout" })
  }
}
