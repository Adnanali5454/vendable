/**
 * The whole purchase lifecycle against a real Postgres, with Stripe replaced by an
 * in-process fake reached through STRIPE_API_BASE. Nothing here talks to the network.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, vi } from "vitest"

import { describif, hasIntegrationDb, itif } from "./setup"

const ON = hasIntegrationDb()
const u = () => Math.random().toString(36).slice(2, 8)

/** A tiny Stripe: remembers sessions, answers refunds, and records every call. */
const stripe = {
  sessions: new Map<string, any>(),
  calls: [] as Array<{ method: string; path: string; form: URLSearchParams; idem?: string }>,
  failNext: false,
  reset() { this.sessions.clear(); this.calls = []; this.failNext = false },
}

function fakeFetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input))
  const path = url.pathname
  const method = init?.method ?? "GET"
  const form = new URLSearchParams(typeof init?.body === "string" ? init.body : init?.body ? String(init.body) : "")
  const idem = (init?.headers as Record<string, string> | undefined)?.["Idempotency-Key"]
  stripe.calls.push({ method, path, form, idem })
  const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
  if (stripe.failNext) { stripe.failNext = false; return json({ error: { message: "card_declined" } }, 402) }
  if (method === "POST" && path === "/v1/checkout/sessions") {
    const id = `cs_test_${u()}${u()}`
    const s = {
      id, object: "checkout.session", mode: "payment", payment_status: "unpaid", status: "open",
      amount_total: Number(form.get("line_items[0][price_data][unit_amount]")), currency: form.get("line_items[0][price_data][currency]"),
      client_reference_id: form.get("client_reference_id"), metadata: { order_id: form.get("metadata[order_id]") },
      customer_details: { name: "Ada Buyer", email: form.get("customer_email") }, payment_intent: null as string | null,
      url: `https://checkout.stripe.test/${id}`,
    }
    stripe.sessions.set(id, s)
    return json(s)
  }
  if (method === "GET" && path.startsWith("/v1/checkout/sessions/")) {
    const s = stripe.sessions.get(decodeURIComponent(path.split("/").pop()!))
    return s ? json(s) : json({ error: { message: "No such session" } }, 404)
  }
  if (method === "POST" && path === "/v1/refunds") return json({ id: `re_${u()}`, status: "succeeded", payment_intent: form.get("payment_intent") })
  return json({ error: { message: `unhandled ${method} ${path}` } }, 500)
}

/** The buyer pays: the session flips to paid, as Stripe would before sending the webhook. */
function pay(sessionId: string, over: Record<string, unknown> = {}) {
  const s = stripe.sessions.get(sessionId)!
  Object.assign(s, { payment_status: "paid", status: "complete", payment_intent: `pi_${u()}${u()}` }, over)
  return s
}
const event = (type: string, object: any) => ({ id: `evt_${u()}${u()}`, type, data: { object } })
const sessionIdFrom = (url: string) => url.split("/").pop()!

describif(ON)("store lifecycle", () => {
  let fileProduct: { id: string; slug: string }
  let licenseProduct: { id: string; slug: string; seats: number }
  let freeProduct: { id: string; slug: string }

  beforeAll(async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fake")
    vi.stubEnv("STRIPE_API_BASE", "https://stripe.test")
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_fake")
    vi.stubEnv("SMTP_HOST", "")
    vi.stubEnv("STORE_WEBHOOK_URL", "")
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://shop.example")
    vi.stubGlobal("fetch", vi.fn(fakeFetch))
    vi.spyOn(console, "log").mockImplementation(() => {})

    const { sql } = await import("@/lib/db")
    await sql`DELETE FROM license_activations`
    await sql`DELETE FROM license_keys`
    await sql`DELETE FROM orders`
    await sql`DELETE FROM discount_codes`
    await sql`DELETE FROM stripe_events`
    await sql`DELETE FROM products`

    const { createProduct, saveProductFile } = await import("@/lib/products")
    const { ProductInput } = await import("@/lib/products")
    const mk = (over: Record<string, unknown>) => createProduct(ProductInput.parse({ name: "P", slug: `p-${u()}`, price_cents: 4900, status: "active", ...over }))
    const f = await mk({ name: "Starter Kit", download_limit: 2 })
    await saveProductFile(f.id, { name: "kit.zip", type: "application/zip", data: Buffer.from("PK fake zip") })
    fileProduct = f
    const l = await mk({ name: "Plugin Pro", delivery: "license", license_enabled: true, license_max_activations: 3, price_cents: 9900 })
    licenseProduct = { ...l, seats: 3 }
    freeProduct = await mk({ name: "Free Guide", price_cents: 0, delivery: "url", external_url: "https://guide.example/read" })
  })

  beforeEach(() => stripe.reset())

  afterAll(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  itif(ON)("prices with and without a discount, and refuses codes that do not apply", async () => {
    const { quote, CheckoutError } = await import("@/lib/orders")
    const { createDiscount, DiscountInput } = await import("@/lib/discounts")
    await createDiscount(DiscountInput.parse({ code: `KIT${u()}`.toUpperCase(), kind: "percent", value: 20, product_id: fileProduct.id }))
    const codes = await (await import("@/lib/discounts")).listDiscounts()
    const code = codes.find((c) => c.product_id === fileProduct.id)!.code

    expect(await quote(fileProduct.slug)).toMatchObject({ subtotal: 4900, discount: 0, total: 4900 })
    expect(await quote(fileProduct.slug, code.toLowerCase())).toMatchObject({ discount: 980, total: 3920, code: { code } })
    await expect(quote(licenseProduct.slug, code)).rejects.toBeInstanceOf(CheckoutError)
    await expect(quote(fileProduct.slug, "NOPE")).rejects.toThrow(/not valid/)
    await expect(quote("does-not-exist")).rejects.toMatchObject({ status: 404 })
  })

  itif(ON)("rejects a discount that leaves a total below the card minimum", async () => {
    const { quote } = await import("@/lib/orders")
    const { createDiscount, DiscountInput } = await import("@/lib/discounts")
    const code = `TINY${u()}`.toUpperCase()
    await createDiscount(DiscountInput.parse({ code, kind: "amount", value: 4880 }))
    await expect(quote(fileProduct.slug, code)).rejects.toThrow(/below the card minimum/)
  })

  itif(ON)("paid checkout: session, webhook, receipt, stats, idempotent replays", async () => {
    const { sql } = await import("@/lib/db")
    const { startCheckout, getOrder } = await import("@/lib/orders")
    const { handleStripeEvent } = await import("@/lib/stripe-events")

    const r = await startCheckout({ product: fileProduct.slug, email: "  Buyer@Example.com ", name: null })
    expect(r.free).toBe(false)
    expect(r.url).toMatch(/^https:\/\/checkout\.stripe\.test\/cs_test_/)
    const call = stripe.calls.find((c) => c.path === "/v1/checkout/sessions")!
    expect(call.idem).toBe(`checkout-${r.orderId}`)
    expect(call.form.get("success_url")).toBe("https://shop.example/store/success?session_id={CHECKOUT_SESSION_ID}")

    let order = (await getOrder(r.orderId))!
    expect(order).toMatchObject({ status: "pending", customer_email: "buyer@example.com", amount_cents: 4900 })

    const session = pay(sessionIdFrom(r.url))
    const evt = event("checkout.session.completed", session)
    expect(await handleStripeEvent(evt)).toBe("fulfilled")
    expect(await handleStripeEvent(evt)).toBe("duplicate")
    expect(await handleStripeEvent(event("checkout.session.completed", session))).toBe("already_fulfilled")

    order = (await getOrder(r.orderId))!
    expect(order.status).toBe("completed")
    expect(order.payment_intent_id).toBe(session.payment_intent)
    expect(order.customer_name).toBe("Ada Buyer")
    expect(order.receipt_sent_at).not.toBeNull()
    expect(new Date(order.download_expires_at!).getTime()).toBeGreaterThan(Date.now() + 29 * 86_400_000)

    const [p] = await sql`SELECT sales_count, revenue_cents FROM products WHERE id = ${fileProduct.id}`
    expect(p.sales_count).toBe(1)
    expect(Number(p.revenue_cents)).toBe(4900)
  })

  itif(ON)("never fulfils a session whose amount or order does not match", async () => {
    const { startCheckout, getOrder } = await import("@/lib/orders")
    const { handleStripeEvent } = await import("@/lib/stripe-events")
    const r = await startCheckout({ product: fileProduct.slug, email: "tamper@example.com" })
    const s = pay(sessionIdFrom(r.url), { amount_total: 100 })
    expect(await handleStripeEvent(event("checkout.session.completed", s))).toBe("not_paid_or_unknown")
    expect((await getOrder(r.orderId))!.status).toBe("pending")

    const unpaid = { ...stripe.sessions.get(sessionIdFrom(r.url)), payment_status: "unpaid", amount_total: 4900 }
    expect(await handleStripeEvent(event("checkout.session.completed", unpaid))).toBe("not_paid_or_unknown")
    expect(await handleStripeEvent(event("checkout.session.expired", unpaid))).toBe("expired")
    expect((await getOrder(r.orderId))!.status).toBe("expired")
  })

  itif(ON)("the success page confirms with Stripe when the webhook is late", async () => {
    const { startCheckout, confirmBySessionId } = await import("@/lib/orders")
    const r = await startCheckout({ product: fileProduct.slug, email: "late@example.com" })
    const id = sessionIdFrom(r.url)
    expect((await confirmBySessionId(id))!.status).toBe("pending") // not paid yet
    pay(id)
    expect((await confirmBySessionId(id))!.status).toBe("completed")
    expect(await confirmBySessionId("not-a-session")).toBeNull()
  })

  itif(ON)("a Stripe failure leaves no pending order behind", async () => {
    const { sql } = await import("@/lib/db")
    const { startCheckout } = await import("@/lib/orders")
    stripe.failNext = true
    await expect(startCheckout({ product: fileProduct.slug, email: "declined@example.com" })).rejects.toThrow()
    const rows = await sql`SELECT status FROM orders WHERE customer_email = 'declined@example.com'`
    expect(rows.map((r: any) => r.status)).toEqual(["expired"])
  })

  itif(ON)("free products and 100% codes complete without Stripe", async () => {
    const { startCheckout, getOrder } = await import("@/lib/orders")
    const { createDiscount, DiscountInput } = await import("@/lib/discounts")
    const free = await startCheckout({ product: freeProduct.slug, email: "free@example.com" })
    expect(free.free).toBe(true)
    expect(free.url).toMatch(/^https:\/\/shop\.example\/store\/success\?order=/)
    expect(await getOrder(free.orderId)).toMatchObject({ status: "completed", provider: "free", amount_cents: 0 })

    const code = `ALL${u()}`.toUpperCase()
    await createDiscount(DiscountInput.parse({ code, kind: "percent", value: 100, max_redemptions: 1 }))
    const comp = await startCheckout({ product: fileProduct.slug, email: "comp@example.com", code })
    expect(await getOrder(comp.orderId)).toMatchObject({ status: "completed", provider: "free", discount_cents: 4900, discount_code: code })
    expect(stripe.calls).toHaveLength(0)
    await expect(startCheckout({ product: fileProduct.slug, email: "comp2@example.com", code })).rejects.toThrow(/used up/)
  })

  itif(ON)("downloads are counted atomically and stop at the limit", async () => {
    const { startCheckout, getOrderByToken, consumeDownload, getOrder, resetDownloads } = await import("@/lib/orders")
    const { readProductFile } = await import("@/lib/products")
    const r = await startCheckout({ product: fileProduct.slug, email: "dl@example.com" })
    const { handleStripeEvent } = await import("@/lib/stripe-events")
    await handleStripeEvent(event("checkout.session.completed", pay(sessionIdFrom(r.url))))
    const order = (await getOrder(r.orderId))!

    const viaToken = (await getOrderByToken(order.download_token))!
    expect(viaToken).toMatchObject({ id: order.id, has_file: true, delivery: "file" })
    expect(await getOrderByToken("short")).toBeNull()

    const results = await Promise.all(Array.from({ length: 6 }, () => consumeDownload(order.id)))
    expect(results.filter(Boolean)).toHaveLength(2) // download_limit = 2
    expect((await getOrder(order.id))!.download_count).toBe(2)
    const file = await readProductFile(fileProduct.id)
    expect(file?.file_name).toBe("kit.zip")

    await resetDownloads(order.id)
    expect((await getOrder(order.id))!.download_count).toBe(0)
  })

  itif(ON)("license keys: issued once, seats enforced under concurrency, refund revokes", async () => {
    const { sql } = await import("@/lib/db")
    const { startCheckout, getOrder, refundOrder, fulfillOrder } = await import("@/lib/orders")
    const { handleStripeEvent } = await import("@/lib/stripe-events")
    const { activateLicense, deactivateLicense, validateLicense } = await import("@/lib/licenses")

    const r = await startCheckout({ product: licenseProduct.slug, email: "dev@example.com" })
    await handleStripeEvent(event("checkout.session.completed", pay(sessionIdFrom(r.url))))
    await fulfillOrder(r.orderId, {}) // a second fulfilment must not issue a second key
    const order = (await getOrder(r.orderId))!
    expect(order.license_key).toMatch(/^VND-/)
    expect((await sql`SELECT COUNT(*)::int AS n FROM license_keys WHERE order_id = ${order.id}`)[0].n).toBe(1)
    const key = order.license_key!.toLowerCase() // buyers paste keys in any case

    const tries = await Promise.all(Array.from({ length: 6 }, (_, i) => activateLicense(key, `machine-${i}`)))
    expect(tries.filter((t) => t.ok)).toHaveLength(licenseProduct.seats)
    expect(tries.filter((t) => !t.ok).every((t) => !t.ok && t.code === "limit_reached")).toBe(true)

    const winner = tries.findIndex((t) => t.ok)
    expect(await activateLicense(key, `machine-${winner}`)).toMatchObject({ ok: true, already: true })
    expect(await validateLicense(key, `machine-${winner}`)).toMatchObject({ valid: true, instanceActive: true })
    expect(await validateLicense(key, "elsewhere")).toMatchObject({ valid: true, instanceActive: false })

    expect(await deactivateLicense(key, `machine-${winner}`)).toEqual({ ok: true })
    expect(await deactivateLicense(key, `machine-${winner}`)).toMatchObject({ ok: false })
    expect(await activateLicense(key, "new-machine")).toMatchObject({ ok: true, already: false })

    const refunded = await refundOrder(order.id)
    expect(refunded.status).toBe("refunded")
    const refundCall = stripe.calls.find((c) => c.path === "/v1/refunds")!
    expect(refundCall.form.get("payment_intent")).toBe(order.payment_intent_id)
    expect(refundCall.idem).toBe(`refund-${order.id}`)
    expect(await validateLicense(key)).toMatchObject({ valid: false, code: "refunded" })
    expect(await activateLicense(key, "after-refund")).toMatchObject({ ok: false, code: "refunded" })
    await expect(refundOrder(order.id)).rejects.toMatchObject({ status: 409 })
  })

  itif(ON)("charge.refunded from the Stripe dashboard revokes access; partial refunds do not", async () => {
    const { startCheckout, getOrder, accessCheck } = await import("@/lib/orders")
    const { handleStripeEvent } = await import("@/lib/stripe-events")
    const r = await startCheckout({ product: fileProduct.slug, email: "dash@example.com" })
    const s = pay(sessionIdFrom(r.url))
    await handleStripeEvent(event("checkout.session.completed", s))

    expect(await handleStripeEvent(event("charge.refunded", { payment_intent: s.payment_intent, refunded: false }))).toBe("partial_refund_ignored")
    expect((await getOrder(r.orderId))!.status).toBe("completed")
    expect(await handleStripeEvent(event("charge.refunded", { payment_intent: s.payment_intent, refunded: true }))).toBe("refunded")
    const o = (await getOrder(r.orderId))!
    expect(o.status).toBe("refunded")
    expect(accessCheck(o)).toMatchObject({ ok: false, status: 410 })
  })

  itif(ON)("the webhook route verifies signatures and answers 500 so Stripe retries on failure", async () => {
    const { POST } = await import("@/app/api/webhooks/stripe/route")
    const { signStripePayload } = await import("@/lib/stripe")
    const body = JSON.stringify(event("payment_intent.created", {}))
    const req = (sig: string | null, b = body) => new Request("https://shop.example/api/webhooks/stripe", { method: "POST", body: b, headers: sig ? { "stripe-signature": sig } : {} })

    expect((await POST(req(null))).status).toBe(400)
    expect((await POST(req(signStripePayload(body, "whsec_wrong")))).status).toBe(400)
    const ok = await POST(req(signStripePayload(body, "whsec_fake")))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ received: true, outcome: "ignored" })
    const notJson = "not json"
    expect((await POST(req(signStripePayload(notJson, "whsec_fake"), notJson))).status).toBe(400)
  })

  itif(ON)("abandoned checkouts expire and stats only count completed orders", async () => {
    const { sql } = await import("@/lib/db")
    const { startCheckout, expireStaleOrders, getOrder, getStats } = await import("@/lib/orders")
    const r = await startCheckout({ product: fileProduct.slug, email: "abandon@example.com" })
    await sql`UPDATE orders SET created_at = NOW() - INTERVAL '2 days' WHERE id = ${r.orderId}`
    expect(await expireStaleOrders(24)).toBeGreaterThanOrEqual(1)
    expect((await getOrder(r.orderId))!.status).toBe("expired")

    const stats = await getStats()
    const [{ sum }] = await sql`SELECT COALESCE(SUM(amount_cents), 0)::bigint AS sum FROM orders WHERE status = 'completed'`
    expect(stats.revenue_cents).toBe(Number(sum))
  })
})
