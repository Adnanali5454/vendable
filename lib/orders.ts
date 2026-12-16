import crypto from "crypto"
import { sql } from "@/lib/db"
import { checkDiscount, findDiscount } from "@/lib/discounts"
import { renderAccessReminder, sendReceipt, sendSaleAlert } from "@/lib/emails"
import { issueLicenseForOrder } from "@/lib/licenses"
import { sendMail } from "@/lib/mailer"
import { belowStripeMinimum, discountFor } from "@/lib/money"
import { getProduct, readinessIssues, type Product } from "@/lib/products"
import { siteUrl } from "@/lib/site"
import { createCheckoutSession, createRefund, isStripeConfigured, retrieveCheckoutSession } from "@/lib/stripe"
import { sendStoreWebhook } from "@/lib/webhooks"

export type OrderStatus = "pending" | "completed" | "refunded" | "expired"

export interface Order {
  id: string
  order_number: string
  product_id: string | null
  product_name: string
  customer_email: string
  customer_name: string | null
  subtotal_cents: number
  discount_cents: number
  amount_cents: number
  currency: string
  discount_code: string | null
  discount_code_id: string | null
  status: OrderStatus
  provider: "stripe" | "free"
  stripe_session_id: string | null
  payment_intent_id: string | null
  download_token: string
  download_count: number
  download_limit: number
  download_expires_at: string | null
  receipt_sent_at: string | null
  completed_at: string | null
  refunded_at: string | null
  created_at: string
  license_key?: string | null
}

export class CheckoutError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

const ORDER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

export function generateOrderNumber(now = new Date()): string {
  const prefix = (process.env.ORDER_PREFIX || "ORD").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || "ORD"
  const ymd = now.toISOString().slice(2, 10).replace(/-/g, "")
  let tail = ""
  for (let i = 0; i < 5; i++) tail += ORDER_ALPHABET[crypto.randomInt(ORDER_ALPHABET.length)]
  return `${prefix}-${ymd}-${tail}`
}

/** 32 random bytes, URL-safe. The token is the buyer's access credential, so it must be unguessable. */
export function generateDownloadToken(): string {
  return crypto.randomBytes(32).toString("base64url")
}

export interface Quote {
  product: Product
  subtotal: number
  discount: number
  total: number
  code: { id: string; code: string } | null
}

/** Price a product for checkout, applying a discount code when given. Throws CheckoutError with a buyer-facing message. */
export async function quote(productRef: string, code?: string | null): Promise<Quote> {
  const product = await getProduct(productRef)
  if (!product || product.status !== "active") throw new CheckoutError("This product is not available.", 404)
  const issues = readinessIssues(product, Boolean(product.file))
  if (issues.length) throw new CheckoutError("This product is not available for purchase yet.", 409)

  let discount = 0
  let applied: Quote["code"] = null
  if (code && code.trim()) {
    const check = checkDiscount(await findDiscount(code), product.id)
    if (!check.ok) throw new CheckoutError(check.reason)
    discount = discountFor(product.price_cents, check.code)
    applied = { id: check.code.id, code: check.code.code }
  }
  const total = product.price_cents - discount
  if (belowStripeMinimum(total, product.currency)) {
    throw new CheckoutError("With this discount the price is below the card minimum. Use a different code.")
  }
  return { product, subtotal: product.price_cents, discount, total, code: applied }
}

export interface CheckoutResult {
  url: string
  orderId: string
  free: boolean
}

export async function startCheckout(input: {
  product: string
  email: string
  name?: string | null
  code?: string | null
}): Promise<CheckoutResult> {
  const q = await quote(input.product, input.code)
  const free = q.total === 0
  if (!free && !isStripeConfigured()) throw new CheckoutError("Payments are not configured on this store yet.", 503)

  const p = q.product
  const rows = await sql`
    INSERT INTO orders (order_number, product_id, product_name, customer_email, customer_name, subtotal_cents,
      discount_cents, amount_cents, currency, discount_code_id, discount_code, provider, download_token, download_limit)
    VALUES (${generateOrderNumber()}, ${p.id}, ${p.name}, ${input.email.trim().toLowerCase()}, ${input.name?.trim() || null},
      ${q.subtotal}, ${q.discount}, ${q.total}, ${p.currency}, ${q.code?.id ?? null}, ${q.code?.code ?? null},
      ${free ? "free" : "stripe"}, ${generateDownloadToken()}, ${p.download_limit})
    RETURNING *`
  const order: Order = rows[0]

  if (free) {
    await fulfillOrder(order.id, {})
    return { url: `${siteUrl()}/store/success?order=${encodeURIComponent(order.download_token)}`, orderId: order.id, free }
  }

  try {
    const session = await createCheckoutSession({
      orderId: order.id,
      orderNumber: order.order_number,
      productName: p.name,
      description: p.tagline || undefined,
      imageUrl: p.thumbnail_url,
      amountCents: q.total,
      currency: p.currency,
      customerEmail: order.customer_email,
      successUrl: `${siteUrl()}/store/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${siteUrl()}/store/${p.slug}?cancelled=1`,
    })
    await sql`UPDATE orders SET stripe_session_id = ${session.id}, updated_at = NOW() WHERE id = ${order.id}`
    return { url: session.url, orderId: order.id, free }
  } catch (err) {
    await sql`UPDATE orders SET status = 'expired', updated_at = NOW() WHERE id = ${order.id}`
    throw err
  }
}

export interface FulfilResult {
  order: Order
  already: boolean
}

/**
 * Mark an order paid and deliver it. Idempotent and safe to call from the webhook and the
 * success page at the same time: the order row is locked, and only the call that moves it
 * from pending to completed sends the receipt.
 */
export async function fulfillOrder(orderId: string, payment: { paymentIntentId?: string | null; customerName?: string | null }): Promise<FulfilResult | null> {
  const result = await sql.transaction(async (tx) => {
    const locked = await tx`SELECT * FROM orders WHERE id = ${orderId} FOR UPDATE`
    const order: Order | undefined = locked[0]
    if (!order) return null
    if (order.status === "completed" || order.status === "refunded") return { order, already: true, product: null, licenseKey: null }

    const prodRows = order.product_id ? await tx`SELECT * FROM products WHERE id = ${order.product_id}` : []
    const product: Product | undefined = prodRows[0]
    const days = product?.download_days ?? 30
    const updated = await tx`
      UPDATE orders SET status = 'completed', completed_at = NOW(), updated_at = NOW(),
        payment_intent_id = COALESCE(${payment.paymentIntentId ?? null}, payment_intent_id),
        customer_name = COALESCE(customer_name, ${payment.customerName ?? null}),
        download_expires_at = NOW() + make_interval(days => ${days})
      WHERE id = ${orderId}
      RETURNING *`
    if (order.product_id) {
      await tx`UPDATE products SET sales_count = sales_count + 1, revenue_cents = revenue_cents + ${order.amount_cents}
        WHERE id = ${order.product_id}`
    }
    if (order.discount_code_id) {
      await tx`UPDATE discount_codes SET redemptions = redemptions + 1 WHERE id = ${order.discount_code_id}`
    }
    let licenseKey: string | null = null
    if (product?.license_enabled) licenseKey = await issueLicenseForOrder(tx, updated[0], product)
    return { order: updated[0] as Order, already: false, product: product ?? null, licenseKey }
  })
  if (!result) return null
  if (result.already) return { order: result.order, already: true }

  const { order, product, licenseKey } = result
  // Delivery runs after the commit: a mail or webhook failure never undoes a paid order.
  try {
    await sendReceipt(order.customer_email, {
      orderNumber: order.order_number,
      productName: order.product_name,
      customerName: order.customer_name,
      amountCents: order.amount_cents,
      discountCents: order.discount_cents,
      currency: order.currency,
      downloadToken: order.download_token,
      downloadLimit: order.download_limit,
      downloadExpiresAt: order.download_expires_at,
      delivery: product?.delivery ?? "file",
      licenseKey,
    })
    await sql`UPDATE orders SET receipt_sent_at = NOW() WHERE id = ${order.id}`
  } catch (err) {
    console.error("[orders] receipt email failed:", order.order_number, err)
  }
  await sendSaleAlert({
    orderNumber: order.order_number,
    productName: order.product_name,
    amountCents: order.amount_cents,
    currency: order.currency,
    customerEmail: order.customer_email,
  }).catch((err) => console.error("[orders] sale alert failed:", err))
  await sendStoreWebhook("order.completed", webhookPayload(order, licenseKey))
  return { order: { ...order, license_key: licenseKey }, already: false }
}

function webhookPayload(order: Order, licenseKey?: string | null) {
  return {
    order_id: order.id,
    order_number: order.order_number,
    product_id: order.product_id,
    product_name: order.product_name,
    email: order.customer_email,
    name: order.customer_name,
    amount_cents: order.amount_cents,
    discount_cents: order.discount_cents,
    discount_code: order.discount_code,
    currency: order.currency,
    provider: order.provider,
    license_key: licenseKey ?? undefined,
  }
}

/**
 * Check that a Stripe Checkout Session really pays for this order: same order id, amount and
 * currency, and payment collected. Pure, so it is unit tested.
 */
export function sessionPaysOrder(session: any, order: Pick<Order, "id" | "amount_cents" | "currency">): boolean {
  if (!session || session.mode !== "payment") return false
  const orderId = session.metadata?.order_id || session.client_reference_id
  if (orderId !== order.id) return false
  if (session.payment_status !== "paid" && session.payment_status !== "no_payment_required") return false
  if (Number(session.amount_total) !== order.amount_cents) return false
  return String(session.currency).toLowerCase() === order.currency.toLowerCase()
}

/** Fulfil from a Stripe Checkout Session object (webhook payload or a fresh API read). */
export async function fulfillFromSession(session: any): Promise<FulfilResult | null> {
  const orderId = session?.metadata?.order_id || session?.client_reference_id
  if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) return null
  const rows = await sql`SELECT * FROM orders WHERE id = ${orderId}`
  const order: Order | undefined = rows[0]
  if (!order) return null
  if (!sessionPaysOrder(session, order)) {
    if (session.payment_status === "paid") console.error("[orders] session does not match order", order.order_number, session.id)
    return null
  }
  if (!order.stripe_session_id) await sql`UPDATE orders SET stripe_session_id = ${session.id} WHERE id = ${order.id}`
  return fulfillOrder(order.id, {
    paymentIntentId: typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id,
    customerName: session.customer_details?.name ?? null,
  })
}

/** Success page fallback: when the webhook has not arrived yet, ask Stripe directly. */
export async function confirmBySessionId(sessionId: string): Promise<Order | null> {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) return null
  const rows = await sql`SELECT * FROM orders WHERE stripe_session_id = ${sessionId}`
  let order: Order | undefined = rows[0]
  if (!order) return null
  if (order.status === "pending" && isStripeConfigured()) {
    try {
      const session = await retrieveCheckoutSession(sessionId)
      const done = await fulfillFromSession(session)
      if (done) order = done.order
    } catch (err) {
      console.error("[orders] could not confirm session", err)
    }
  }
  return order
}

export async function markRefunded(order: Order): Promise<Order | null> {
  const updated = await sql.transaction(async (tx) => {
    const rows = await tx`UPDATE orders SET status = 'refunded', refunded_at = NOW(), updated_at = NOW()
      WHERE id = ${order.id} AND status = 'completed' RETURNING *`
    if (!rows[0]) return null
    if (order.product_id) {
      await tx`UPDATE products SET sales_count = GREATEST(sales_count - 1, 0),
        revenue_cents = GREATEST(revenue_cents - ${order.amount_cents}, 0) WHERE id = ${order.product_id}`
    }
    await tx`UPDATE license_keys SET status = 'revoked' WHERE order_id = ${order.id}`
    return rows[0] as Order
  })
  if (updated) await sendStoreWebhook("order.refunded", webhookPayload(updated))
  return updated
}

/** Admin refund: refund through Stripe (paid orders), then revoke access. */
export async function refundOrder(orderId: string): Promise<Order> {
  const order = await getOrder(orderId)
  if (!order) throw new CheckoutError("Order not found.", 404)
  if (order.status !== "completed") throw new CheckoutError("Only completed orders can be refunded.", 409)
  if (order.provider === "stripe" && order.amount_cents > 0) {
    if (!order.payment_intent_id) throw new CheckoutError("This order has no Stripe payment to refund.", 409)
    await createRefund(order.payment_intent_id, order.id)
  }
  return (await markRefunded(order)) ?? (await getOrder(orderId))!
}

export async function getOrder(id: string): Promise<Order | null> {
  const rows = await sql`
    SELECT o.*, l.license_key FROM orders o LEFT JOIN license_keys l ON l.order_id = o.id WHERE o.id = ${id}`
  return rows[0] || null
}

export async function getOrderByToken(token: string): Promise<(Order & { delivery: string | null; has_file: boolean; external_url: string | null }) | null> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null
  const rows = await sql`
    SELECT o.*, l.license_key, p.delivery, p.external_url, (f.product_id IS NOT NULL) AS has_file
    FROM orders o
    LEFT JOIN license_keys l ON l.order_id = o.id
    LEFT JOIN products p ON p.id = o.product_id
    LEFT JOIN product_files f ON f.product_id = o.product_id
    WHERE o.download_token = ${token}`
  return rows[0] || null
}

export type AccessCheck = { ok: true } | { ok: false; reason: string; status: number }

/** Can this order still be downloaded? Pure, so it is unit tested. */
export function accessCheck(
  o: Pick<Order, "status" | "download_count" | "download_limit" | "download_expires_at">,
  now = new Date(),
): AccessCheck {
  if (o.status === "refunded") return { ok: false, reason: "This order was refunded.", status: 410 }
  if (o.status !== "completed") return { ok: false, reason: "This order is not paid yet.", status: 402 }
  if (o.download_expires_at && new Date(o.download_expires_at) <= now)
    return { ok: false, reason: "This download link has expired. Ask the store for a new one.", status: 410 }
  if (o.download_count >= o.download_limit)
    return { ok: false, reason: "The download limit for this order has been reached.", status: 429 }
  return { ok: true }
}

/** Take one download from the allowance. Atomic, so parallel requests cannot exceed the limit. */
export async function consumeDownload(orderId: string): Promise<boolean> {
  const rows = await sql`
    UPDATE orders SET download_count = download_count + 1, updated_at = NOW()
    WHERE id = ${orderId} AND status = 'completed' AND download_count < download_limit
      AND (download_expires_at IS NULL OR download_expires_at > NOW())
    RETURNING id`
  return rows.length > 0
}

export async function resetDownloads(orderId: string, extraDays = 30): Promise<Order | null> {
  const rows = await sql`
    UPDATE orders SET download_count = 0, download_expires_at = NOW() + make_interval(days => ${extraDays}), updated_at = NOW()
    WHERE id = ${orderId} AND status = 'completed' RETURNING id`
  return rows[0] ? getOrder(orderId) : null
}

export async function resendReceipt(orderId: string): Promise<boolean> {
  const order = await getOrder(orderId)
  if (!order || order.status !== "completed") return false
  const product = order.product_id ? await getProduct(order.product_id) : null
  await sendReceipt(order.customer_email, {
    orderNumber: order.order_number,
    productName: order.product_name,
    customerName: order.customer_name,
    amountCents: order.amount_cents,
    discountCents: order.discount_cents,
    currency: order.currency,
    downloadToken: order.download_token,
    downloadLimit: order.download_limit,
    downloadExpiresAt: order.download_expires_at,
    delivery: product?.delivery ?? "file",
    licenseKey: order.license_key ?? null,
  })
  await sql`UPDATE orders SET receipt_sent_at = NOW() WHERE id = ${orderId}`
  return true
}

/** "Lost my link": email every completed order for an address. Says nothing about whether any exist. */
export async function emailAccessLinks(email: string): Promise<number> {
  const orders = await sql`
    SELECT o.order_number, o.product_name, o.download_token, COALESCE(p.delivery, 'file') AS delivery
    FROM orders o LEFT JOIN products p ON p.id = o.product_id
    WHERE lower(o.customer_email) = ${email.trim().toLowerCase()} AND o.status = 'completed'
    ORDER BY o.created_at DESC LIMIT 50`
  if (orders.length === 0) return 0
  const m = renderAccessReminder(orders)
  await sendMail({ to: email.trim(), subject: m.subject, html: m.html, text: m.text })
  return orders.length
}

export async function listOrders(opts: { status?: string; q?: string; limit?: number; offset?: number } = {}) {
  const status = opts.status && opts.status !== "all" ? opts.status : null
  const q = opts.q?.trim() ? `%${opts.q.trim().toLowerCase()}%` : null
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200)
  const offset = Math.max(opts.offset ?? 0, 0)
  const rows = await sql`
    SELECT o.*, COUNT(*) OVER()::int AS total_count FROM orders o
    WHERE (${status}::text IS NULL OR o.status = ${status})
      AND (${q}::text IS NULL OR lower(o.customer_email) LIKE ${q} OR lower(o.order_number) LIKE ${q}
           OR lower(o.product_name) LIKE ${q})
    ORDER BY o.created_at DESC LIMIT ${limit} OFFSET ${offset}`
  return { orders: rows as Order[], total: rows[0]?.total_count ?? 0 }
}

/** Pending orders whose checkout was abandoned. Stripe sessions here expire after an hour. */
export async function expireStaleOrders(olderThanHours = 24): Promise<number> {
  const rows = await sql`
    UPDATE orders SET status = 'expired', updated_at = NOW()
    WHERE status = 'pending' AND created_at < NOW() - make_interval(hours => ${olderThanHours})
    RETURNING id`
  return rows.length
}

export async function getStats() {
  const [totals] = await sql`
    SELECT
      COALESCE(SUM(amount_cents) FILTER (WHERE status = 'completed'), 0)::bigint AS revenue_cents,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS orders,
      COUNT(DISTINCT lower(customer_email)) FILTER (WHERE status = 'completed')::int AS customers,
      COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunds,
      COALESCE(SUM(amount_cents) FILTER (WHERE status = 'completed' AND completed_at > NOW() - INTERVAL '30 days'), 0)::bigint AS revenue_30d,
      COUNT(*) FILTER (WHERE status = 'completed' AND completed_at > NOW() - INTERVAL '30 days')::int AS orders_30d
    FROM orders`
  const currencies = await sql`SELECT DISTINCT currency FROM orders WHERE status = 'completed'`
  const byMonth = await sql`
    SELECT to_char(date_trunc('month', completed_at), 'YYYY-MM') AS month,
      SUM(amount_cents)::bigint AS revenue_cents, COUNT(*)::int AS orders
    FROM orders WHERE status = 'completed' AND completed_at > date_trunc('month', NOW()) - INTERVAL '11 months'
    GROUP BY 1 ORDER BY 1`
  const top = await sql`
    SELECT id, name, slug, sales_count, revenue_cents, currency FROM products
    WHERE sales_count > 0 ORDER BY revenue_cents DESC LIMIT 5`
  return {
    revenue_cents: Number(totals.revenue_cents),
    revenue_30d: Number(totals.revenue_30d),
    orders: totals.orders,
    orders_30d: totals.orders_30d,
    customers: totals.customers,
    refunds: totals.refunds,
    mixed_currencies: currencies.length > 1,
    currency: currencies[0]?.currency ?? process.env.STORE_CURRENCY ?? "usd",
    by_month: byMonth.map((r: any) => ({ month: r.month, revenue_cents: Number(r.revenue_cents), orders: r.orders })),
    top_products: top.map((r: any) => ({ ...r, revenue_cents: Number(r.revenue_cents) })),
  }
}
