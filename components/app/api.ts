// components/app/api.ts
"use client"

/** fetch JSON from the admin API; sends the user to the login page on 401 and throws the API error message otherwise. */
export async function api<T = any>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {}
  const res = await fetch(path, {
    ...rest,
    headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(rest.headers ?? {}) },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  })
  if (res.status === 401) {
    window.location.href = `/admin/login?next=${encodeURIComponent(window.location.pathname)}`
    throw new Error("Signed out")
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data as T
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "never"
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return "just now"
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  if (h < 48) return `${h} h ago`
  return `${Math.round(h / 24)} days ago`
}


export function money(minor: number, currency = "usd"): string {
  const zero = ["jpy", "krw", "vnd", "clp", "xof", "xaf", "pyg", "ugx", "rwf"].includes(currency.toLowerCase())
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(zero ? minor : minor / 100)
  } catch {
    return `${(zero ? minor : minor / 100).toFixed(zero ? 0 : 2)} ${currency.toUpperCase()}`
  }
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—"
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
}

export const ORDER_TONE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  refunded: "bg-rose-50 text-rose-700 border-rose-200",
  expired: "bg-zinc-100 text-zinc-500 border-zinc-200",
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  draft: "bg-zinc-100 text-zinc-600 border-zinc-200",
  archived: "bg-zinc-100 text-zinc-500 border-zinc-200",
  revoked: "bg-rose-50 text-rose-700 border-rose-200",
}
