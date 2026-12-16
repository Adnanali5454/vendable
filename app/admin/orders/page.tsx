"use client"
import { useCallback, useEffect, useState } from "react"
import { Download, Search } from "lucide-react"
import { toast } from "sonner"

import { api, money, shortDate } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"

type Order = {
  id: string; order_number: string; product_name: string; customer_email: string; customer_name: string | null
  subtotal_cents: number; discount_cents: number; amount_cents: number; currency: string; discount_code: string | null
  status: string; provider: string; payment_intent_id: string | null; download_count: number; download_limit: number
  download_expires_at: string | null; receipt_sent_at: string | null; completed_at: string | null; refunded_at: string | null
  created_at: string; license_key?: string | null; access_url?: string | null
}

const PAGE = 50

export default function Orders() {
  const [status, setStatus] = useState("all")
  const [q, setQ] = useState("")
  const [offset, setOffset] = useState(0)
  const [data, setData] = useState<{ orders: Order[]; total: number } | null>(null)
  const [open, setOpen] = useState<Order | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    const p = new URLSearchParams({ status, q, limit: String(PAGE), offset: String(offset) })
    api<{ orders: Order[]; total: number }>(`/api/admin/orders?${p}`).then(setData).catch((e) => toast.error(e.message))
  }, [status, q, offset])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  async function openOrder(id: string) {
    try { setOpen((await api<{ order: Order }>(`/api/admin/orders/${id}`)).order) } catch (e: any) { toast.error(e.message) }
  }

  async function act(action: "refund" | "resend" | "reset-downloads") {
    if (!open) return
    if (action === "refund" && !confirm(`Refund ${money(open.amount_cents, open.currency)} to ${open.customer_email}? Access and any license key are revoked.`)) return
    setBusy(true)
    try {
      await api(`/api/admin/orders/${open.id}/${action}`, { method: "POST" })
      toast.success(action === "refund" ? "Refunded" : action === "resend" ? "Receipt sent again" : "Downloads reset for 30 days")
      await openOrder(open.id)
      load()
    } catch (e: any) { toast.error(e.message) } finally { setBusy(false) }
  }

  const csvHref = `/api/admin/orders?${new URLSearchParams({ status, q, format: "csv" })}`
  return (
    <>
      <PageHeader title="Orders" description="Every checkout, paid or not." actions={<Button variant="outline" asChild><a href={csvHref}><Download /> CSV</a></Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Email, order number or product" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0) }} /></div>
        <Select value={status} onValueChange={(v) => { setStatus(v); setOffset(0) }}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>{["all", "completed", "pending", "refunded", "expired"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {!data ? <Skeleton className="h-64" /> : data.orders.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">No orders match.</Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3">Order</th><th className="p-3">Customer</th><th className="p-3">Product</th><th className="p-3 text-right">Amount</th><th className="p-3">Status</th><th className="p-3">Date</th></tr>
            </thead>
            <tbody className="divide-y">
              {data.orders.map((o) => (
                <tr key={o.id} className="cursor-pointer hover:bg-muted/40" onClick={() => openOrder(o.id)}>
                  <td className="p-3 font-mono text-xs">{o.order_number}</td>
                  <td className="max-w-56 truncate p-3">{o.customer_email}</td>
                  <td className="max-w-56 truncate p-3">{o.product_name}</td>
                  <td className="p-3 text-right font-medium">{money(o.amount_cents, o.currency)}{o.discount_code && <div className="text-xs font-normal text-muted-foreground">{o.discount_code}</div>}</td>
                  <td className="p-3"><StatusBadge status={o.status} /></td>
                  <td className="whitespace-nowrap p-3 text-muted-foreground">{shortDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t p-3 text-xs text-muted-foreground">
            <span>{offset + 1}–{offset + data.orders.length} of {data.total}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
              <Button variant="outline" size="sm" disabled={offset + PAGE >= data.total} onClick={() => setOffset(offset + PAGE)}>Next</Button>
            </div>
          </div>
        </Card>
      )}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-lg">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">{open.order_number} <StatusBadge status={open.status} /></DialogTitle>
                <DialogDescription>{open.product_name}</DialogDescription>
              </DialogHeader>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Customer</dt><dd className="break-all">{open.customer_name ? `${open.customer_name} · ` : ""}{open.customer_email}</dd>
                <dt className="text-muted-foreground">Amount</dt><dd>{money(open.amount_cents, open.currency)}{open.discount_cents > 0 && <span className="text-muted-foreground"> ({money(open.subtotal_cents, open.currency)} − {money(open.discount_cents, open.currency)} with {open.discount_code})</span>}</dd>
                <dt className="text-muted-foreground">Payment</dt><dd className="break-all">{open.provider === "free" ? "Free order" : open.payment_intent_id ?? "Not paid"}</dd>
                <dt className="text-muted-foreground">Created</dt><dd>{new Date(open.created_at).toLocaleString()}</dd>
                {open.completed_at && <><dt className="text-muted-foreground">Paid</dt><dd>{new Date(open.completed_at).toLocaleString()}</dd></>}
                {open.refunded_at && <><dt className="text-muted-foreground">Refunded</dt><dd>{new Date(open.refunded_at).toLocaleString()}</dd></>}
                {open.status === "completed" && <><dt className="text-muted-foreground">Downloads</dt><dd>{open.download_count} of {open.download_limit}, until {shortDate(open.download_expires_at)}</dd></>}
                <dt className="text-muted-foreground">Receipt</dt><dd>{open.receipt_sent_at ? `sent ${new Date(open.receipt_sent_at).toLocaleString()}` : "not sent"}</dd>
                {open.license_key && <><dt className="text-muted-foreground">License</dt><dd className="font-mono">{open.license_key}</dd></>}
              </dl>
              {open.access_url && (
                <div className="rounded-lg bg-muted p-3 text-xs"><div className="mb-1 text-muted-foreground">Access link (share only with the buyer)</div><div className="break-all font-mono">{open.access_url}</div></div>
              )}
              {open.status === "completed" && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => act("resend")}>Resend receipt</Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => act("reset-downloads")}>Reset downloads</Button>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => act("refund")}>{open.provider === "free" ? "Revoke access" : "Refund"}</Button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
