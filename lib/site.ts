/** Public origin for links in emails and Stripe redirects. No trailing slash. */
export function siteUrl(): string {
  const url = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || `http://localhost:${process.env.PORT || 3000}`
  return url.replace(/\/+$/, "")
}

export function storeName(): string {
  return process.env.NEXT_PUBLIC_STORE_NAME || "Vendable"
}
