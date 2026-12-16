import { describe, expect, it } from "vitest"
import { checkDiscount, DiscountInput, normalizeCode, type DiscountCode } from "@/lib/discounts"
import { ProductInput, productProblems, readinessIssues, slugify } from "@/lib/products"

const code = (over: Partial<DiscountCode> = {}): DiscountCode => ({
  id: "d1", code: "LAUNCH", kind: "percent", value: 20, product_id: null, max_redemptions: null, redemptions: 0,
  starts_at: null, expires_at: null, active: true, created_at: "2026-12-01T00:00:00Z", ...over,
})
const now = new Date("2027-01-01T12:00:00Z")

describe("checkDiscount", () => {
  it("accepts a live store-wide code", () => {
    expect(checkDiscount(code(), "p1", now)).toMatchObject({ ok: true })
  })
  it("respects product scope", () => {
    expect(checkDiscount(code({ product_id: "p1" }), "p1", now).ok).toBe(true)
    expect(checkDiscount(code({ product_id: "p2" }), "p1", now)).toMatchObject({ ok: false, reason: expect.stringMatching(/does not apply/) })
  })
  it("respects the window and the active switch", () => {
    expect(checkDiscount(null, "p1", now).ok).toBe(false)
    expect(checkDiscount(code({ active: false }), "p1", now).ok).toBe(false)
    expect(checkDiscount(code({ starts_at: "2027-01-02T00:00:00Z" }), "p1", now)).toMatchObject({ reason: expect.stringMatching(/not active yet/) })
    expect(checkDiscount(code({ expires_at: "2027-01-01T12:00:00Z" }), "p1", now)).toMatchObject({ reason: expect.stringMatching(/expired/) })
  })
  it("stops at the redemption cap", () => {
    expect(checkDiscount(code({ max_redemptions: 10, redemptions: 9 }), "p1", now).ok).toBe(true)
    expect(checkDiscount(code({ max_redemptions: 10, redemptions: 10 }), "p1", now)).toMatchObject({ reason: expect.stringMatching(/used up/) })
  })
})

describe("DiscountInput", () => {
  it("uppercases and validates the code", () => {
    expect(DiscountInput.parse({ code: " launch-20 ", kind: "percent", value: 20 }).code).toBe("LAUNCH-20")
    expect(normalizeCode(" x1 ")).toBe("X1")
    expect(DiscountInput.safeParse({ code: "a", kind: "percent", value: 20 }).success).toBe(false)
    expect(DiscountInput.safeParse({ code: "BAD CODE", kind: "percent", value: 20 }).success).toBe(false)
  })
  it("caps percentages and orders the window", () => {
    expect(DiscountInput.safeParse({ code: "BIG", kind: "percent", value: 101 }).success).toBe(false)
    expect(DiscountInput.safeParse({ code: "BIG", kind: "amount", value: 10100 }).success).toBe(true)
    expect(DiscountInput.safeParse({ code: "WIN", kind: "percent", value: 5, starts_at: "2027-02-01T00:00:00Z", expires_at: "2027-01-01T00:00:00Z" }).success).toBe(false)
  })
  it("rejects unknown fields", () => {
    expect(DiscountInput.safeParse({ code: "X1", kind: "percent", value: 5, redemptions: 99 }).success).toBe(false)
  })
})

const base = { name: "Kit", slug: "kit", price_cents: 4900 }

describe("ProductInput and productProblems", () => {
  it("fills safe defaults", () => {
    const p = ProductInput.parse(base)
    expect(p).toMatchObject({ status: "draft", delivery: "file", currency: "usd", download_limit: 5, download_days: 30, license_enabled: false })
  })
  it("validates slugs, currencies and URLs", () => {
    expect(ProductInput.safeParse({ ...base, slug: "-bad" }).success).toBe(false)
    expect(ProductInput.safeParse({ ...base, slug: "Has Space" }).success).toBe(false)
    expect(ProductInput.parse({ ...base, slug: "UPPER-ok" }).slug).toBe("upper-ok")
    expect(ProductInput.safeParse({ ...base, currency: "dollars" }).success).toBe(false)
    expect(ProductInput.safeParse({ ...base, external_url: "javascript:alert(1)" }).success).toBe(false)
    expect(ProductInput.safeParse({ ...base, thumbnail_url: "https://cdn.example/a.png" }).success).toBe(true)
  })
  it("catches inconsistent combinations", () => {
    expect(productProblems(ProductInput.parse({ ...base, delivery: "url" }))).toMatch(/needs a URL/)
    expect(productProblems(ProductInput.parse({ ...base, delivery: "license" }))).toMatch(/license keys/)
    expect(productProblems(ProductInput.parse({ ...base, compare_at_cents: 4900 }))).toMatch(/compare-at/)
    expect(productProblems(ProductInput.parse({ ...base, compare_at_cents: 6900 }))).toBeNull()
  })
  it("knows when a product cannot be sold yet", () => {
    expect(readinessIssues({ delivery: "file", external_url: null, license_enabled: false }, false)).toHaveLength(1)
    expect(readinessIssues({ delivery: "file", external_url: null, license_enabled: false }, true)).toEqual([])
    expect(readinessIssues({ delivery: "url", external_url: "https://x.example", license_enabled: false }, false)).toEqual([])
    expect(readinessIssues({ delivery: "license", external_url: null, license_enabled: true }, false)).toEqual([])
  })
  it("slugifies names", () => {
    expect(slugify("  Café Starter Kit (2027)! ")).toBe("cafe-starter-kit-2027")
    expect(slugify("!!!")).toBe("product")
    expect(slugify("x".repeat(150))).toHaveLength(100)
  })
})
