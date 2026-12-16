import { sql } from "@/lib/db"
import { fulfillFromSession, markRefunded, type Order } from "@/lib/orders"

/**
 * Handle one verified Stripe event. Stripe may deliver an event more than once and in any order,
 * so every branch is idempotent and the event id is recorded once it has been handled.
 */
export async function handleStripeEvent(event: { id: string; type: string; data?: { object?: any } }): Promise<string> {
  if (!event?.id || !event.type) return "ignored"
  const seen = await sql`SELECT 1 FROM stripe_events WHERE id = ${event.id}`
  if (seen.length) return "duplicate"

  const obj = event.data?.object
  let outcome = "ignored"
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // For delayed methods (bank debits) the first event arrives unpaid; the async one follows.
      const done = await fulfillFromSession(obj)
      outcome = done ? (done.already ? "already_fulfilled" : "fulfilled") : "not_paid_or_unknown"
      break
    }
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed": {
      const orderId = obj?.metadata?.order_id || obj?.client_reference_id
      if (orderId && /^[0-9a-f-]{36}$/i.test(orderId)) {
        const rows = await sql`UPDATE orders SET status = 'expired', updated_at = NOW()
          WHERE id = ${orderId} AND status = 'pending' RETURNING id`
        outcome = rows.length ? "expired" : "unchanged"
      }
      break
    }
    case "charge.refunded": {
      // Only a full refund revokes access. Partial refunds are left to the store owner.
      const pi = typeof obj?.payment_intent === "string" ? obj.payment_intent : obj?.payment_intent?.id
      if (pi && obj?.refunded === true) {
        const rows = await sql`SELECT * FROM orders WHERE payment_intent_id = ${pi} AND status = 'completed'`
        if (rows[0]) {
          await markRefunded(rows[0] as Order)
          outcome = "refunded"
        } else outcome = "unchanged"
      } else outcome = "partial_refund_ignored"
      break
    }
  }
  await sql`INSERT INTO stripe_events (id, type) VALUES (${event.id}, ${event.type}) ON CONFLICT (id) DO NOTHING`
  return outcome
}
