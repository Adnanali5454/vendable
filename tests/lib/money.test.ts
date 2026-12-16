import { describe, expect, it } from "vitest"
import { belowStripeMinimum, discountFor, formatMoney, isCurrency, parseMoney } from "@/lib/money"

describe("formatMoney", () => {
  it("formats two-decimal currencies from minor units", () => {
    expect(formatMoney(4900, "usd")).toBe("$49.00")
    expect(formatMoney(1999, "EUR")).toBe("€19.99")
  })
  it("treats zero-decimal currencies as whole units, like Stripe", () => {
    expect(formatMoney(1500, "jpy")).toBe("¥1,500")
  })
  it("falls back to a plain label for unknown codes", () => {
    expect(formatMoney(100, "zzz")).toMatch(/1\.00|ZZZ/)
  })
})

describe("parseMoney", () => {
  it("parses decimal strings into minor units", () => {
    expect(parseMoney("19.99", "usd")).toBe(1999)
    expect(parseMoney("19.9", "usd")).toBe(1990)
    expect(parseMoney("19", "usd")).toBe(1900)
    expect(parseMoney("1,250.50", "usd")).toBe(125050)
    expect(parseMoney(" 0 ", "usd")).toBe(0)
  })
  it("rejects bad input", () => {
    for (const bad of ["", "abc", "-1", "1.999", "1.", ".5", "1e3"]) expect(parseMoney(bad, "usd")).toBeNull()
  })
  it("refuses decimals for zero-decimal currencies", () => {
    expect(parseMoney("1500", "jpy")).toBe(1500)
    expect(parseMoney("15.5", "jpy")).toBeNull()
  })
})

describe("discountFor", () => {
  it("applies percentages with rounding", () => {
    expect(discountFor(4900, { kind: "percent", value: 20 })).toBe(980)
    expect(discountFor(999, { kind: "percent", value: 33 })).toBe(330)
    expect(discountFor(4900, { kind: "percent", value: 100 })).toBe(4900)
  })
  it("caps percentages at 100 and amounts at the price", () => {
    expect(discountFor(4900, { kind: "percent", value: 150 })).toBe(4900)
    expect(discountFor(4900, { kind: "amount", value: 10_000 })).toBe(4900)
    expect(discountFor(4900, { kind: "amount", value: 500 })).toBe(500)
  })
  it("is zero for free products or non-positive values", () => {
    expect(discountFor(0, { kind: "percent", value: 50 })).toBe(0)
    expect(discountFor(4900, { kind: "amount", value: 0 })).toBe(0)
    expect(discountFor(4900, { kind: "amount", value: -5 })).toBe(0)
  })
})

describe("belowStripeMinimum", () => {
  it("flags totals between zero and the card minimum", () => {
    expect(belowStripeMinimum(0, "usd")).toBe(false)
    expect(belowStripeMinimum(49, "usd")).toBe(true)
    expect(belowStripeMinimum(50, "usd")).toBe(false)
  })
})

describe("isCurrency", () => {
  it("accepts lowercase ISO codes only", () => {
    expect(isCurrency("usd")).toBe(true)
    expect(isCurrency("USD")).toBe(false)
    expect(isCurrency("us")).toBe(false)
  })
})
