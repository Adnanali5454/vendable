import { afterEach, describe, expect, it, vi } from "vitest"
import { checkoutForm, createCheckoutSession, signStripePayload, StripeError, verifyStripeSignature } from "@/lib/stripe"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const SECRET = "whsec_test_secret"
const BODY = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" })

describe("verifyStripeSignature", () => {
  const now = 1_800_000_000

  it("accepts a header produced the way Stripe produces it", () => {
    expect(verifyStripeSignature(BODY, signStripePayload(BODY, SECRET, now), SECRET, 300, now)).toBe(true)
  })
  it("accepts when any of several v1 signatures matches (secret rotation)", () => {
    const good = signStripePayload(BODY, SECRET, now).split("v1=")[1]
    expect(verifyStripeSignature(BODY, `t=${now},v1=${"0".repeat(64)},v1=${good}`, SECRET, 300, now)).toBe(true)
  })
  it("rejects a changed body", () => {
    expect(verifyStripeSignature(BODY + " ", signStripePayload(BODY, SECRET, now), SECRET, 300, now)).toBe(false)
  })
  it("rejects the wrong secret", () => {
    expect(verifyStripeSignature(BODY, signStripePayload(BODY, "whsec_other", now), SECRET, 300, now)).toBe(false)
  })
  it("rejects replays outside the tolerance, in both directions", () => {
    expect(verifyStripeSignature(BODY, signStripePayload(BODY, SECRET, now - 301), SECRET, 300, now)).toBe(false)
    expect(verifyStripeSignature(BODY, signStripePayload(BODY, SECRET, now + 301), SECRET, 300, now)).toBe(false)
  })
  it("rejects missing or malformed headers and a missing secret", () => {
    for (const h of [null, "", "garbage", `t=${now}`, `v1=abc`, `t=abc,v1=${"a".repeat(64)}`, `t=${now},v1=zz`]) {
      expect(verifyStripeSignature(BODY, h, SECRET, 300, now)).toBe(false)
    }
    expect(verifyStripeSignature(BODY, signStripePayload(BODY, SECRET, now), undefined, 300, now)).toBe(false)
  })
  it("rejects a signature of the wrong length without throwing", () => {
    expect(verifyStripeSignature(BODY, `t=${now},v1=abcd`, SECRET, 300, now)).toBe(false)
  })
})

const INPUT = {
  orderId: "11111111-1111-1111-1111-111111111111",
  orderNumber: "ORD-261216-ABCDE",
  productName: "Starter Kit",
  amountCents: 3920,
  currency: "USD",
  customerEmail: "buyer@example.com",
  successUrl: "https://shop.example/store/success?session_id={CHECKOUT_SESSION_ID}",
  cancelUrl: "https://shop.example/store/starter-kit?cancelled=1",
}

describe("checkoutForm", () => {
  it("sends one line item at the order's exact amount and ties the session to the order", () => {
    const f = checkoutForm(INPUT)
    expect(f.get("mode")).toBe("payment")
    expect(f.get("line_items[0][price_data][unit_amount]")).toBe("3920")
    expect(f.get("line_items[0][price_data][currency]")).toBe("usd")
    expect(f.get("metadata[order_id]")).toBe(INPUT.orderId)
    expect(f.get("client_reference_id")).toBe(INPUT.orderId)
    expect(f.get("payment_intent_data[metadata][order_id]")).toBe(INPUT.orderId)
    expect(f.get("customer_email")).toBe("buyer@example.com")
    expect(f.get("success_url")).toContain("{CHECKOUT_SESSION_ID}")
  })
  it("expires the session in about an hour", () => {
    const exp = Number(checkoutForm(INPUT).get("expires_at"))
    const inAnHour = Math.floor(Date.now() / 1000) + 3600
    expect(Math.abs(exp - inAnHour)).toBeLessThan(5)
  })
  it("only sends https images and trims long descriptions", () => {
    expect(checkoutForm({ ...INPUT, imageUrl: "http://x.example/a.png" }).has("line_items[0][price_data][product_data][images][0]")).toBe(false)
    expect(checkoutForm({ ...INPUT, imageUrl: "https://x.example/a.png" }).get("line_items[0][price_data][product_data][images][0]")).toBe("https://x.example/a.png")
    expect(checkoutForm({ ...INPUT, description: "x".repeat(900) }).get("line_items[0][price_data][product_data][description]")).toHaveLength(500)
  })
})

describe("createCheckoutSession", () => {
  it("posts with the secret key and an idempotency key per order", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123")
    vi.stubEnv("STRIPE_API_BASE", "https://stripe.mock")
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "cs_test_1", url: "https://checkout.example/cs_test_1" }), { status: 200 }))
    vi.stubGlobal("fetch", fetchMock)
    const s = await createCheckoutSession(INPUT)
    expect(s).toEqual({ id: "cs_test_1", url: "https://checkout.example/cs_test_1" })
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://stripe.mock/v1/checkout/sessions")
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe("Bearer sk_test_123")
    expect(headers["Idempotency-Key"]).toBe(`checkout-${INPUT.orderId}`)
  })
  it("turns Stripe errors into StripeError with the API message", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123")
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "Invalid currency", code: "parameter_invalid" } }), { status: 400 })))
    await expect(createCheckoutSession(INPUT)).rejects.toBeInstanceOf(StripeError)
  })
  it("refuses to call Stripe without a key", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    await expect(createCheckoutSession(INPUT)).rejects.toThrow(/not configured/)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
