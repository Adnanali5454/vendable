import { afterEach, describe, expect, it, vi } from "vitest"
import { accessCheck, generateDownloadToken, generateOrderNumber, sessionPaysOrder } from "@/lib/orders"

afterEach(() => vi.unstubAllEnvs())

const ORDER = { id: "22222222-2222-2222-2222-222222222222", amount_cents: 3920, currency: "usd" }
const paid = (over: Record<string, unknown> = {}) => ({
  id: "cs_test_1",
  mode: "payment",
  payment_status: "paid",
  amount_total: 3920,
  currency: "usd",
  metadata: { order_id: ORDER.id },
  ...over,
})

describe("sessionPaysOrder", () => {
  it("accepts a paid session for this order at this amount", () => {
    expect(sessionPaysOrder(paid(), ORDER)).toBe(true)
    expect(sessionPaysOrder(paid({ currency: "USD" }), ORDER)).toBe(true)
    expect(sessionPaysOrder(paid({ metadata: {}, client_reference_id: ORDER.id }), ORDER)).toBe(true)
  })
  it("accepts no_payment_required (100% Stripe-side promotions)", () => {
    expect(sessionPaysOrder(paid({ payment_status: "no_payment_required" }), ORDER)).toBe(true)
  })
  it("rejects unpaid, other-order, other-amount, other-currency and non-payment sessions", () => {
    expect(sessionPaysOrder(paid({ payment_status: "unpaid" }), ORDER)).toBe(false)
    expect(sessionPaysOrder(paid({ metadata: { order_id: "someone-else" } }), ORDER)).toBe(false)
    expect(sessionPaysOrder(paid({ amount_total: 100 }), ORDER)).toBe(false)
    expect(sessionPaysOrder(paid({ currency: "eur" }), ORDER)).toBe(false)
    expect(sessionPaysOrder(paid({ mode: "subscription" }), ORDER)).toBe(false)
    expect(sessionPaysOrder(null, ORDER)).toBe(false)
  })
})

describe("accessCheck", () => {
  const now = new Date("2027-01-10T00:00:00Z")
  const ok = { status: "completed", download_count: 0, download_limit: 5, download_expires_at: "2027-02-01T00:00:00Z" } as const

  it("allows a paid order within limits", () => {
    expect(accessCheck(ok, now)).toEqual({ ok: true })
    expect(accessCheck({ ...ok, download_expires_at: null }, now)).toEqual({ ok: true })
  })
  it("blocks refunded and unpaid orders with the right status codes", () => {
    expect(accessCheck({ ...ok, status: "refunded" }, now)).toMatchObject({ ok: false, status: 410 })
    expect(accessCheck({ ...ok, status: "pending" }, now)).toMatchObject({ ok: false, status: 402 })
    expect(accessCheck({ ...ok, status: "expired" }, now)).toMatchObject({ ok: false, status: 402 })
  })
  it("blocks expired links, exactly at the expiry instant too", () => {
    expect(accessCheck({ ...ok, download_expires_at: "2027-01-09T00:00:00Z" }, now)).toMatchObject({ ok: false, status: 410 })
    expect(accessCheck({ ...ok, download_expires_at: now.toISOString() }, now)).toMatchObject({ ok: false, status: 410 })
  })
  it("blocks when the download limit is used up", () => {
    expect(accessCheck({ ...ok, download_count: 4 }, now)).toEqual({ ok: true })
    expect(accessCheck({ ...ok, download_count: 5 }, now)).toMatchObject({ ok: false, status: 429 })
  })
})

describe("order numbers and tokens", () => {
  it("uses the prefix, the date and an unambiguous tail", () => {
    vi.stubEnv("ORDER_PREFIX", "shop")
    expect(generateOrderNumber(new Date("2026-12-16T10:00:00Z"))).toMatch(/^SHOP-261216-[2-9A-HJKMNP-Z]{5}$/)
  })
  it("sanitises a bad prefix and falls back to ORD", () => {
    vi.stubEnv("ORDER_PREFIX", "!!")
    expect(generateOrderNumber()).toMatch(/^ORD-/)
    vi.stubEnv("ORDER_PREFIX", "a-very-long-prefix")
    expect(generateOrderNumber().split("-")[0]).toBe("AVERYL")
  })
  it("issues 256-bit URL-safe download tokens that do not repeat", () => {
    const tokens = new Set(Array.from({ length: 200 }, generateDownloadToken))
    expect(tokens.size).toBe(200)
    for (const t of tokens) expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })
})
