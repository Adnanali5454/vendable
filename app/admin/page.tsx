"use client"
import Link from "next/link"
import { useEffect, useState } from "react"
import { CheckCircle2, CircleAlert, Package, Receipt, Users, Wallet } from "lucide-react"

import { api, money, shortDate } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

type Stats = {
  revenue_cents: number
  revenue_30d: number
  orders: number
  orders_30d: number
  customers: number
  refunds: number
  currency: string
  mixed_currencies: boolean
  by_month: { month: string; revenue_cents: number; orders: number }[]
  top_products: { id: string; name: string; sales_count: number; revenue_cents: number; currency: string }[]
  recent: { id: string; order_number: string; product_name: string; customer_email: string; amount_cents: number; currency: string; status: string; created_at: string }[]
  setup: { stripe_key: boolean; stripe_live: boolean; stripe_webhook: boolean; smtp: boolean; public_url: boolean; active_products: number; sellable_products: number }
}

function Stat({ icon: Icon, label, value, hint }: { icon: any; label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center gap-2 text-sm text-muted-foreground"><Icon className="size-4" /> {label}</div>
        <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
        {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  )
}

export default function Overview() {
  const [s, setS] = useState<Stats | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { api<Stats>("/api/admin/stats").then(setS).catch((e) => setError(e.message)) }, [])

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!s) return <div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>

  const cur = s.currency
  const max = Math.max(1, ...s.by_month.map((m) => m.revenue_cents))
  const steps = [
    { done: s.setup.stripe_key, label: "Stripe secret key", hint: "STRIPE_SECRET_KEY in .env" },
    { done: s.setup.stripe_webhook, label: "Stripe webhook secret", hint: "Endpoint /api/webhooks/stripe, then STRIPE_WEBHOOK_SECRET" },
    { done: s.setup.smtp, label: "Email delivery", hint: "SMTP_HOST and friends, so buyers get receipts" },
    { done: s.setup.public_url, label: "Public URL", hint: "NEXT_PUBLIC_APP_URL set to your https origin" },
    { done: s.setup.sellable_products > 0, label: "A product ready to sell", hint: "Active, with its file or link" },
  ]
  const pending = steps.filter((x) => !x.done)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Overview"
        description={s.setup.stripe_key ? (s.setup.stripe_live ? "Live mode: real payments." : "Test mode: use Stripe test cards.") : "Payments are not configured yet."}
        actions={<Button asChild><Link href="/admin/products/new">New product</Link></Button>}
      />

      {pending.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardHeader className="pb-2"><CardTitle className="text-base">Finish setting up</CardTitle></CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2">
            {steps.map((x) => (
              <div key={x.label} className="flex items-start gap-2 text-sm">
                {x.done ? <CheckCircle2 className="mt-0.5 size-4 text-emerald-600" /> : <CircleAlert className="mt-0.5 size-4 text-amber-600" />}
                <div><div className="font-medium">{x.label}</div>{!x.done && <div className="text-xs text-muted-foreground">{x.hint}</div>}</div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Wallet} label="Revenue" value={money(s.revenue_cents, cur)} hint={`${money(s.revenue_30d, cur)} in the last 30 days${s.mixed_currencies ? " · several currencies" : ""}`} />
        <Stat icon={Receipt} label="Orders" value={String(s.orders)} hint={`${s.orders_30d} in the last 30 days`} />
        <Stat icon={Users} label="Customers" value={String(s.customers)} hint={`${s.refunds} refunded orders`} />
        <Stat icon={Package} label="Products on sale" value={String(s.setup.sellable_products)} hint={`${s.setup.active_products} active`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base">Revenue by month</CardTitle></CardHeader>
          <CardContent>
            {s.by_month.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Sales will show up here.</p>
            ) : (
              <div className="flex h-48 items-end gap-2">
                {s.by_month.map((m) => (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${m.month}: ${money(m.revenue_cents, cur)}, ${m.orders} orders`}>
                    <div className="w-full rounded-t-md bg-primary/80" style={{ height: `${Math.max(4, (m.revenue_cents / max) * 160)}px` }} />
                    <div className="text-[10px] text-muted-foreground">{m.month.slice(2)}</div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Top products</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {s.top_products.length === 0 && <p className="text-sm text-muted-foreground">No sales yet.</p>}
            {s.top_products.map((p) => (
              <Link key={p.id} href={`/admin/products/${p.id}`} className="flex items-center justify-between gap-2 text-sm hover:underline">
                <span className="truncate">{p.name}</span>
                <span className="shrink-0 text-muted-foreground">{p.sales_count} · {money(p.revenue_cents, p.currency)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Recent orders</CardTitle><Button variant="ghost" size="sm" asChild><Link href="/admin/orders">All orders</Link></Button></CardHeader>
        <CardContent className="divide-y">
          {s.recent.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No orders yet.</p>}
          {s.recent.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{o.product_name}</div>
                <div className="truncate text-xs text-muted-foreground">{o.customer_email} · {o.order_number} · {shortDate(o.created_at)}</div>
              </div>
              <div className="flex items-center gap-3"><span className="font-medium">{money(o.amount_cents, o.currency)}</span><StatusBadge status={o.status} /></div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
