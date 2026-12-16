"use client"
import { useCallback, useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { api, shortDate } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"

type Discount = {
  id: string; code: string; kind: "percent" | "amount"; value: number; product_id: string | null; product_name?: string | null
  max_redemptions: number | null; redemptions: number; starts_at: string | null; expires_at: string | null; active: boolean
}
type ProductLite = { id: string; name: string; currency: string }

const BLANK = { code: "", kind: "percent" as "percent" | "amount", value: "20", product_id: "any", max: "", starts: "", expires: "" }

function describe(d: Discount, products: ProductLite[]) {
  if (d.kind === "percent") return `${d.value}% off`
  const cur = products.find((p) => p.id === d.product_id)?.currency
  return `${(d.value / 100).toFixed(2)}${cur ? ` ${cur.toUpperCase()}` : ""} off`
}

function state(d: Discount): { label: string; tone: string } {
  const now = Date.now()
  if (!d.active) return { label: "Paused", tone: "text-muted-foreground" }
  if (d.expires_at && new Date(d.expires_at).getTime() <= now) return { label: "Expired", tone: "text-muted-foreground" }
  if (d.starts_at && new Date(d.starts_at).getTime() > now) return { label: "Scheduled", tone: "text-amber-700" }
  if (d.max_redemptions !== null && d.redemptions >= d.max_redemptions) return { label: "Used up", tone: "text-muted-foreground" }
  return { label: "Live", tone: "text-emerald-700" }
}

export default function Discounts() {
  const [list, setList] = useState<Discount[] | null>(null)
  const [products, setProducts] = useState<ProductLite[]>([])
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(BLANK)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    api<{ discounts: Discount[] }>("/api/admin/discounts").then((d) => setList(d.discounts)).catch((e) => toast.error(e.message))
  }, [])
  useEffect(() => {
    load()
    api<{ products: ProductLite[] }>("/api/admin/products").then((d) => setProducts(d.products)).catch(() => {})
  }, [load])

  async function create(e: React.FormEvent) {
    e.preventDefault()
    const value = form.kind === "percent" ? Number.parseInt(form.value, 10) : Math.round(Number.parseFloat(form.value) * 100)
    if (!Number.isFinite(value) || value < 1) return toast.error("Enter a positive value")
    setBusy(true)
    try {
      await api("/api/admin/discounts", {
        method: "POST",
        json: {
          code: form.code,
          kind: form.kind,
          value,
          product_id: form.product_id === "any" ? null : form.product_id,
          max_redemptions: form.max ? Number.parseInt(form.max, 10) : null,
          starts_at: form.starts ? new Date(form.starts).toISOString() : null,
          expires_at: form.expires ? new Date(form.expires).toISOString() : null,
        },
      })
      toast.success(`Code ${form.code.toUpperCase()} created`)
      setOpen(false)
      setForm(BLANK)
      load()
    } catch (err: any) { toast.error(err.message) } finally { setBusy(false) }
  }

  async function toggle(d: Discount, active: boolean) {
    try { await api(`/api/admin/discounts/${d.id}`, { method: "PATCH", json: { active } }); load() } catch (e: any) { toast.error(e.message) }
  }
  async function remove(d: Discount) {
    if (!confirm(`Delete ${d.code}? Orders that used it keep their record of the code.`)) return
    try { await api(`/api/admin/discounts/${d.id}`, { method: "DELETE" }); toast.success("Deleted"); load() } catch (e: any) { toast.error(e.message) }
  }

  const set = (k: keyof typeof BLANK) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value })

  return (
    <>
      <PageHeader title="Discounts" description="Codes buyers type at checkout. Percent or fixed amount, store-wide or for one product." actions={<Button onClick={() => setOpen(true)}><Plus /> New code</Button>} />
      {!list ? <Skeleton className="h-48" /> : list.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">No discount codes yet.</Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3">Code</th><th className="p-3">Discount</th><th className="p-3">Applies to</th><th className="p-3">Used</th><th className="p-3">Window</th><th className="p-3">State</th><th className="p-3" /></tr>
            </thead>
            <tbody className="divide-y">
              {list.map((d) => {
                const s = state(d)
                return (
                  <tr key={d.id}>
                    <td className="p-3 font-mono font-medium">{d.code}</td>
                    <td className="p-3">{describe(d, products)}</td>
                    <td className="max-w-48 truncate p-3">{d.product_name ?? "All products"}</td>
                    <td className="p-3 tabular-nums">{d.redemptions}{d.max_redemptions !== null && ` / ${d.max_redemptions}`}</td>
                    <td className="whitespace-nowrap p-3 text-muted-foreground">{d.starts_at || d.expires_at ? `${d.starts_at ? shortDate(d.starts_at) : "now"} → ${d.expires_at ? shortDate(d.expires_at) : "no end"}` : "Always"}</td>
                    <td className={`p-3 font-medium ${s.tone}`}>{s.label}</td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-3">
                        <Switch checked={d.active} onCheckedChange={(v) => toggle(d, v)} aria-label={`Turn ${d.code} ${d.active ? "off" : "on"}`} />
                        <Button size="icon" variant="ghost" onClick={() => remove(d)} aria-label={`Delete ${d.code}`}><Trash2 /></Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New discount code</DialogTitle>
            <DialogDescription>Codes are case-insensitive and stored in capitals.</DialogDescription>
          </DialogHeader>
          <form id="discount-form" onSubmit={create} className="grid gap-4">
            <div className="grid gap-1.5"><Label htmlFor="code">Code</Label><Input id="code" required value={form.code} onChange={set("code")} placeholder="LAUNCH20" className="font-mono uppercase" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label>Type</Label>
                <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v as "percent" | "amount" })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="percent">Percent off</SelectItem><SelectItem value="amount">Fixed amount off</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5"><Label htmlFor="value">{form.kind === "percent" ? "Percent" : "Amount"}</Label><Input id="value" required inputMode="decimal" value={form.value} onChange={set("value")} /></div>
            </div>
            <div className="grid gap-1.5"><Label>Applies to</Label>
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="any">All products</SelectItem>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
              </Select>
              {form.kind === "amount" && form.product_id === "any" && <p className="text-xs text-muted-foreground">A fixed amount is taken in each product's own currency.</p>}
            </div>
            <div className="grid gap-1.5"><Label htmlFor="max">Maximum uses (optional)</Label><Input id="max" inputMode="numeric" value={form.max} onChange={set("max")} placeholder="Unlimited" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5"><Label htmlFor="starts">Starts (optional)</Label><Input id="starts" type="datetime-local" value={form.starts} onChange={set("starts")} /></div>
              <div className="grid gap-1.5"><Label htmlFor="expires">Expires (optional)</Label><Input id="expires" type="datetime-local" value={form.expires} onChange={set("expires")} /></div>
            </div>
          </form>
          <DialogFooter><Button type="submit" form="discount-form" disabled={busy}>Create code</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
