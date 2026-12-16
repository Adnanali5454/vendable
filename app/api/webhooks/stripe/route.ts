import { NextResponse } from "next/server"
import { verifyStripeSignature } from "@/lib/stripe"
import { handleStripeEvent } from "@/lib/stripe-events"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

/**
 * POST /api/webhooks/stripe
 * Subscribe the endpoint to: checkout.session.completed, checkout.session.async_payment_succeeded,
 * checkout.session.async_payment_failed, checkout.session.expired and charge.refunded.
 */
export async function POST(request: Request) {
  const raw = await request.text()
  if (!verifyStripeSignature(raw, request.headers.get("stripe-signature"), process.env.STRIPE_WEBHOOK_SECRET)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }
  let event: any
  try {
    event = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }
  try {
    const outcome = await handleStripeEvent(event)
    return NextResponse.json({ received: true, outcome })
  } catch (err) {
    // A 500 makes Stripe retry later, which is what we want for a transient database error.
    console.error("[stripe-webhook]", event?.type, err)
    return NextResponse.json({ error: "Processing failed" }, { status: 500 })
  }
}
