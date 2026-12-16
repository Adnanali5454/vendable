/**
 * Money helpers. Amounts are integers in the currency's minor unit (cents for USD).
 * Zero-decimal currencies (JPY, KRW ...) are stored as whole units, exactly like Stripe.
 */

export const ZERO_DECIMAL = new Set([
  "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
])

/** Currencies offered in the admin. Any 3-letter ISO code Stripe supports also works. */
export const COMMON_CURRENCIES = ["usd", "eur", "gbp", "inr", "cad", "aud", "sgd", "aed", "jpy"]

export function isCurrency(code: string): boolean {
  return /^[a-z]{3}$/.test(code)
}

export function formatMoney(minor: number, currency: string, locale = "en-US"): string {
  const cur = currency.toLowerCase()
  const value = ZERO_DECIMAL.has(cur) ? minor : minor / 100
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: cur.toUpperCase() }).format(value)
  } catch {
    return `${value.toFixed(ZERO_DECIMAL.has(cur) ? 0 : 2)} ${cur.toUpperCase()}`
  }
}

/** Parse "19.99" (or "1999" for zero-decimal currencies) into minor units. Returns null when invalid. */
export function parseMoney(input: string, currency: string): number | null {
  const s = input.trim().replace(/,/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const zero = ZERO_DECIMAL.has(currency.toLowerCase())
  if (zero) return s.includes(".") ? null : Number(s)
  const [whole, frac = ""] = s.split(".")
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"))
}

export interface DiscountRule {
  kind: "percent" | "amount"
  value: number
}

/**
 * Discount in minor units for a price. Percent values are whole percents (1-100);
 * amount values are minor units. Never more than the price, never negative.
 */
export function discountFor(priceMinor: number, rule: DiscountRule): number {
  if (priceMinor <= 0 || rule.value <= 0) return 0
  const raw = rule.kind === "percent" ? Math.round((priceMinor * Math.min(rule.value, 100)) / 100) : rule.value
  return Math.max(0, Math.min(priceMinor, raw))
}

/**
 * Stripe refuses charges below a minimum (about 0.50 USD, varies by currency). A discounted
 * price that lands between 0 and this floor is rejected at checkout rather than sent to Stripe.
 */
export function belowStripeMinimum(amountMinor: number, currency: string): boolean {
  if (amountMinor === 0) return false
  // 0.50 in two-decimal currencies, 50 units in zero-decimal ones (JPY and similar).
  void currency
  return amountMinor < 50
}
