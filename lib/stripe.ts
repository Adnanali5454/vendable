import crypto from "crypto"

/**
 * Minimal Stripe client over fetch: Checkout Sessions, refunds and webhook signatures.
 * No SDK, so the whole payment surface is readable in one file.
 *
 *   STRIPE_SECRET_KEY       sk_test_... or sk_live_... (or a restricted key with Checkout + Refunds write)
 *   STRIPE_WEBHOOK_SECRET   whsec_... from the webhook endpoint you create in the Stripe dashboard
 *   STRIPE_API_BASE         optional, for tests and proxies (default https://api.stripe.com)
 */

export class StripeError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message)
    this.name = "StripeError"
  }
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY)
}

function apiBase(): string {
  return (process.env.STRIPE_API_BASE || "https://api.stripe.com").replace(/\/$/, "")
}

async function stripeRequest(path: string, init: { method?: string; form?: URLSearchParams; idempotencyKey?: string } = {}) {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new StripeError("Stripe is not configured (STRIPE_SECRET_KEY is empty)", 500)
  const headers: Record<string, string> = { Authorization: `Bearer ${key}` }
  if (init.form) headers["Content-Type"] = "application/x-www-form-urlencoded"
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey
  const res = await fetch(`${apiBase()}/v1${path}`, {
    method: init.method || (init.form ? "POST" : "GET"),
    headers,
    body: init.form,
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new StripeError(body?.error?.message || `Stripe answered ${res.status}`, res.status, body?.error?.code)
  }
  return body
}

export interface CheckoutInput {
  orderId: string
  orderNumber: string
  productName: string
  description?: string
  imageUrl?: string | null
  amountCents: number
  currency: string
  customerEmail: string
  successUrl: string
  cancelUrl: string
}

export interface CheckoutSession {
  id: string
  url: string
}

/** Build the form body for POST /v1/checkout/sessions. Exported for tests. */
export function checkoutForm(input: CheckoutInput): URLSearchParams {
  const f = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": input.currency.toLowerCase(),
    "line_items[0][price_data][unit_amount]": String(input.amountCents),
    "line_items[0][price_data][product_data][name]": input.productName,
    customer_email: input.customerEmail,
    client_reference_id: input.orderId,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    "metadata[order_id]": input.orderId,
    "metadata[order_number]": input.orderNumber,
    "payment_intent_data[metadata][order_id]": input.orderId,
    "payment_intent_data[metadata][order_number]": input.orderNumber,
    // 1 hour is enough for a checkout and keeps abandoned pending orders short-lived.
    expires_at: String(Math.floor(Date.now() / 1000) + 60 * 60),
  })
  if (input.description) f.set("line_items[0][price_data][product_data][description]", input.description.slice(0, 500))
  if (input.imageUrl && /^https:\/\//.test(input.imageUrl)) f.set("line_items[0][price_data][product_data][images][0]", input.imageUrl)
  return f
}

export async function createCheckoutSession(input: CheckoutInput): Promise<CheckoutSession> {
  const s = await stripeRequest("/checkout/sessions", { form: checkoutForm(input), idempotencyKey: `checkout-${input.orderId}` })
  return { id: s.id, url: s.url }
}

export async function retrieveCheckoutSession(id: string): Promise<any> {
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(id)}`)
}

export async function createRefund(paymentIntentId: string, orderId: string): Promise<any> {
  const form = new URLSearchParams({ payment_intent: paymentIntentId, "metadata[order_id]": orderId })
  return stripeRequest("/refunds", { form, idempotencyKey: `refund-${orderId}` })
}

/**
 * Verify a Stripe-Signature header (`t=<unix>,v1=<hex>[,v1=...]`) against the raw body.
 * Rejects signatures older than `toleranceSec` to stop replays.
 */
export function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string | undefined,
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (!header || !secret) return false
  let timestamp = ""
  const signatures: string[] = []
  for (const part of header.split(",")) {
    const [k, v] = part.split("=", 2).map((x) => x?.trim())
    if (k === "t") timestamp = v || ""
    else if (k === "v1" && v) signatures.push(v)
  }
  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false
  if (Math.abs(nowSec - Number(timestamp)) > toleranceSec) return false
  const expected = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  const exp = Buffer.from(expected, "hex")
  return signatures.some((sig) => {
    if (!/^[0-9a-f]+$/i.test(sig)) return false
    const got = Buffer.from(sig, "hex")
    return got.length === exp.length && crypto.timingSafeEqual(got, exp)
  })
}

/** Produce a header the way Stripe does. Used by tests and the local webhook simulator. */
export function signStripePayload(rawBody: string, secret: string, timestamp = Math.floor(Date.now() / 1000)): string {
  const sig = crypto.createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")
  return `t=${timestamp},v1=${sig}`
}
