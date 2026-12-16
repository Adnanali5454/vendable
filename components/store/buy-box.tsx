"use client"
import { useState } from "react"
import { Loader2 } from "lucide-react"
import { money } from "@/components/app/api"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

type Quote = { subtotal_cents: number; discount_cents: number; total_cents: number; currency: string; code: string | null }

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.")
  return data as T
}

export function BuyBox({ slug, free }: { slug: string; free: boolean }) {
  const [email, setEmail] = useState("")
  const [name, setName] = useState("")
  const [code, setCode] = useState("")
  const [quote, setQuote] = useState<Quote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<"quote" | "pay" | null>(null)

  async function apply() {
    if (!code.trim()) return
    setBusy("quote"); setError(null)
    try { setQuote(await post<Quote>("/api/store/quote", { product: slug, code })) } catch (e: any) { setQuote(null); setError(e.message) } finally { setBusy(null) }
  }

  async function checkout(e: React.FormEvent) {
    e.preventDefault()
    setBusy("pay"); setError(null)
    try {
      const r = await post<{ url: string }>("/api/store/checkout", { product: slug, email, name: name || null, code: quote?.code ?? null })
      window.location.assign(r.url)
    } catch (err: any) { setError(err.message); setBusy(null) }
  }

  const total = quote ? (quote.total_cents === 0 ? "Free" : money(quote.total_cents, quote.currency)) : null
  return (
    <form onSubmit={checkout} className="grid gap-3">
      <div className="grid gap-1.5"><Label htmlFor="email">Email for your receipt</Label><Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" /></div>
      <div className="grid gap-1.5"><Label htmlFor="name">Name (optional)</Label><Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></div>
      {!free && (
        <div className="grid gap-1.5">
          <Label htmlFor="code">Discount code</Label>
          <div className="flex gap-2">
            <Input id="code" value={code} onChange={(e) => { setCode(e.target.value); setQuote(null) }} className="font-mono uppercase" placeholder="Optional" />
            <Button type="button" variant="outline" onClick={apply} disabled={!code.trim() || busy !== null}>{busy === "quote" ? <Loader2 className="animate-spin" /> : "Apply"}</Button>
          </div>
        </div>
      )}
      {quote && quote.discount_cents > 0 && (
        <div className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          {quote.code} saves {money(quote.discount_cents, quote.currency)}. You pay <strong>{total}</strong>.
        </div>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" size="lg" disabled={busy !== null}>
        {busy === "pay" && <Loader2 className="animate-spin" />}
        {free || quote?.total_cents === 0 ? "Get it now" : quote ? `Pay ${total}` : "Buy now"}
      </Button>
    </form>
  )
}
