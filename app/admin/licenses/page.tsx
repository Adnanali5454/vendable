"use client"
import { useCallback, useEffect, useState } from "react"
import { Search, X } from "lucide-react"
import { toast } from "sonner"

import { api, shortDate, timeAgo } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"

type License = {
  id: string; license_key: string; customer_email: string; product_name: string | null; order_number?: string | null
  order_status?: string; status: "active" | "revoked"; max_activations: number; activations: number; expires_at: string | null; created_at: string
}
type Activation = { id: string; instance: string; label: string | null; created_at: string; last_seen_at: string | null }

function effective(l: License): string {
  if (l.order_status === "refunded") return "refunded"
  if (l.status === "revoked") return "revoked"
  if (l.expires_at && new Date(l.expires_at) <= new Date()) return "expired"
  return "active"
}

export default function Licenses() {
  const [q, setQ] = useState("")
  const [list, setList] = useState<License[] | null>(null)
  const [open, setOpen] = useState<License | null>(null)
  const [acts, setActs] = useState<Activation[] | null>(null)

  const load = useCallback(() => {
    api<{ licenses: License[] }>(`/api/admin/licenses?${new URLSearchParams({ q })}`).then((d) => {
      setList(d.licenses)
      setOpen((cur) => (cur ? d.licenses.find((l) => l.id === cur.id) ?? cur : cur))
    }).catch((e) => toast.error(e.message))
  }, [q])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  async function show(l: License) {
    setOpen(l)
    setActs(null)
    try { setActs((await api<{ activations: Activation[] }>(`/api/admin/licenses/${l.id}`)).activations) } catch (e: any) { toast.error(e.message) }
  }
  async function setStatus(status: "active" | "revoked") {
    if (!open) return
    if (status === "revoked" && !confirm(`Revoke ${open.license_key}? Every validation call for it fails from now on.`)) return
    try { await api(`/api/admin/licenses/${open.id}`, { method: "PATCH", json: { status } }); toast.success(status === "revoked" ? "Revoked" : "Restored"); load() } catch (e: any) { toast.error(e.message) }
  }
  async function free(a: Activation) {
    if (!open) return
    try {
      await api(`/api/admin/licenses/${open.id}/activations/${a.id}`, { method: "DELETE" })
      toast.success("Seat freed")
      setActs((cur) => cur?.filter((x) => x.id !== a.id) ?? null)
      load()
    } catch (e: any) { toast.error(e.message) }
  }

  return (
    <>
      <PageHeader title="License keys" description="Issued automatically for products with licensing on. Your software checks them with the public license API." />
      <div className="relative mb-4 max-w-md"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" /><Input className="pl-9" placeholder="Email or key" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      {!list ? <Skeleton className="h-48" /> : list.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">{q ? "No keys match." : "No license keys issued yet."}</Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3">Key</th><th className="p-3">Customer</th><th className="p-3">Product</th><th className="p-3">Seats</th><th className="p-3">Expires</th><th className="p-3">Status</th></tr>
            </thead>
            <tbody className="divide-y">
              {list.map((l) => (
                <tr key={l.id} className="cursor-pointer hover:bg-muted/40" onClick={() => show(l)}>
                  <td className="whitespace-nowrap p-3 font-mono text-xs">{l.license_key}</td>
                  <td className="max-w-56 truncate p-3">{l.customer_email}</td>
                  <td className="max-w-48 truncate p-3">{l.product_name ?? "Deleted product"}</td>
                  <td className="p-3 tabular-nums">{l.activations} / {l.max_activations}</td>
                  <td className="whitespace-nowrap p-3 text-muted-foreground">{l.expires_at ? shortDate(l.expires_at) : "Never"}</td>
                  <td className="p-3"><StatusBadge status={effective(l)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-h-[calc(100vh-4rem)] overflow-y-auto sm:max-w-lg">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2 font-mono text-base">{open.license_key} <StatusBadge status={effective(open)} /></DialogTitle>
                <DialogDescription>{open.product_name ?? "Deleted product"} · {open.customer_email}{open.order_number ? ` · ${open.order_number}` : ""}</DialogDescription>
              </DialogHeader>
              <div>
                <div className="mb-2 text-sm font-medium">Activations ({open.activations} of {open.max_activations} seats)</div>
                {!acts ? <Skeleton className="h-16" /> : acts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Not activated on any machine yet.</p>
                ) : (
                  <ul className="divide-y rounded-lg border text-sm">
                    {acts.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 p-3">
                        <div className="min-w-0">
                          <div className="truncate font-mono text-xs">{a.instance}</div>
                          <div className="text-xs text-muted-foreground">{a.label ? `${a.label} · ` : ""}activated {shortDate(a.created_at)}, last seen {timeAgo(a.last_seen_at)}</div>
                        </div>
                        <Button size="sm" variant="ghost" onClick={() => free(a)}><X /> Free seat</Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex gap-2 pt-2">
                {open.status === "active"
                  ? <Button size="sm" variant="destructive" onClick={() => setStatus("revoked")}>Revoke key</Button>
                  : <Button size="sm" variant="outline" onClick={() => setStatus("active")} disabled={open.order_status === "refunded"}>Restore key</Button>}
              </div>
              {open.order_status === "refunded" && <p className="text-xs text-muted-foreground">The order was refunded, so this key stays invalid even if restored.</p>}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
