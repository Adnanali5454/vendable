"use client"
import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, FileUp, Trash2 } from "lucide-react"
import { toast } from "sonner"

import { api, money } from "@/components/app/api"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"

export type AdminProduct = {
  id: string
  name: string
  slug: string
  tagline: string
  description: string
  price_cents: number
  compare_at_cents: number | null
  currency: string
  status: "draft" | "active" | "archived"
  delivery: "file" | "url" | "license"
  external_url: string | null
  thumbnail_url: string | null
  features: string[]
  download_limit: number
  download_days: number
  license_enabled: boolean
  license_max_activations: number
  license_days: number | null
  sort_order: number
  sales_count?: number
  revenue_cents?: number
  file?: { file_name: string; size_bytes: number; uploaded_at: string } | null
}

const ZERO = ["jpy", "krw", "vnd", "clp", "xof", "xaf", "pyg", "ugx", "rwf"]
const toMajor = (minor: number | null, cur: string) => (minor == null ? "" : ZERO.includes(cur) ? String(minor) : (minor / 100).toFixed(2))
function toMinor(s: string, cur: string): number | null {
  const t = s.trim().replace(/,/g, "")
  if (!t) return null
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return NaN
  return ZERO.includes(cur) ? Math.round(Number(t)) : Math.round(Number(t) * 100)
}
const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100)

export const EMPTY_PRODUCT: AdminProduct = {
  id: "",
  name: "",
  slug: "",
  tagline: "",
  description: "",
  price_cents: 1900,
  compare_at_cents: null,
  currency: "usd",
  status: "draft",
  delivery: "file",
  external_url: null,
  thumbnail_url: null,
  features: [],
  download_limit: 5,
  download_days: 30,
  license_enabled: false,
  license_max_activations: 3,
  license_days: null,
  sort_order: 0,
}

export function ProductForm({ initial, issues: initialIssues = [] }: { initial: AdminProduct; issues?: string[] }) {
  const router = useRouter()
  const isNew = !initial.id
  const [p, setP] = useState(initial)
  const [price, setPrice] = useState(toMajor(initial.price_cents, initial.currency))
  const [compare, setCompare] = useState(toMajor(initial.compare_at_cents, initial.currency))
  const [features, setFeatures] = useState(initial.features.join("\n"))
  const [slugTouched, setSlugTouched] = useState(!isNew)
  const [busy, setBusy] = useState(false)
  const [issues, setIssues] = useState(initialIssues)
  const fileRef = useRef<HTMLInputElement>(null)
  const set = <K extends keyof AdminProduct>(k: K, v: AdminProduct[K]) => setP((x) => ({ ...x, [k]: v }))

  async function save() {
    const price_cents = toMinor(price, p.currency)
    const compare_at_cents = toMinor(compare, p.currency)
    if (price_cents === null || Number.isNaN(price_cents)) return toast.error("Enter a price, for example 19.00 (0 for free).")
    if (Number.isNaN(compare_at_cents)) return toast.error("The compare-at price is not a number.")
    const body = {
      name: p.name,
      slug: p.slug,
      tagline: p.tagline,
      description: p.description,
      price_cents,
      compare_at_cents,
      currency: p.currency,
      status: p.status,
      delivery: p.delivery,
      external_url: p.external_url?.trim() || null,
      thumbnail_url: p.thumbnail_url?.trim() || null,
      features: features.split("\n").map((f) => f.trim()).filter(Boolean),
      download_limit: p.download_limit,
      download_days: p.download_days,
      license_enabled: p.license_enabled || p.delivery === "license",
      license_max_activations: p.license_max_activations,
      license_days: p.license_days,
      sort_order: p.sort_order,
    }
    setBusy(true)
    try {
      const res = await api<{ product: AdminProduct; issues?: string[] }>(isNew ? "/api/admin/products" : `/api/admin/products/${p.id}`, {
        method: isNew ? "POST" : "PUT",
        json: body,
      })
      toast.success(isNew ? "Product created" : "Saved")
      if (isNew) router.replace(`/admin/products/${res.product.id}`)
      else {
        setP(res.product)
        setIssues(res.issues ?? [])
      }
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function upload(file: File) {
    const form = new FormData()
    form.append("file", file)
    setBusy(true)
    try {
      const res = await api<{ product: AdminProduct }>(`/api/admin/products/${p.id}/file`, { method: "POST", body: form })
      set("file", res.product.file)
      setIssues((x) => x.filter((i) => !i.startsWith("Upload")))
      toast.success("File uploaded")
    } catch (e: any) {
      toast.error(e.message)
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  async function remove() {
    if (!confirm(p.sales_count ? "This product has orders, so it will be archived instead of deleted. Continue?" : "Delete this product?")) return
    try {
      const r = await api<{ result: string }>(`/api/admin/products/${p.id}`, { method: "DELETE" })
      toast.success(r.result === "archived" ? "Archived" : "Deleted")
      router.replace("/admin/products")
    } catch (e: any) {
      toast.error(e.message)
    }
  }

  const priceMinor = toMinor(price, p.currency)

  return (
    <div className="space-y-6">
      {!isNew && issues.length > 0 && p.status === "active" && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <div><b>Not purchasable yet.</b> {issues.join(" ")}</div>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader><CardTitle className="text-base">Product</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={p.name} maxLength={200} onChange={(e) => { set("name", e.target.value); if (!slugTouched) set("slug", slugify(e.target.value)) }} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="slug">URL</Label>
                <div className="flex items-center gap-2"><span className="text-sm text-muted-foreground">/store/</span>
                  <Input id="slug" value={p.slug} onChange={(e) => { setSlugTouched(true); set("slug", e.target.value.toLowerCase()) }} /></div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="tagline">Tagline</Label>
                <Input id="tagline" value={p.tagline} maxLength={300} placeholder="One line that sells it" onChange={(e) => set("tagline", e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" rows={9} value={p.description} onChange={(e) => set("description", e.target.value)} placeholder="Markdown: **bold**, lists with -, headings with ##, [links](https://...)" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="features">What&apos;s included</Label>
                <Textarea id="features" rows={4} value={features} onChange={(e) => setFeatures(e.target.value)} placeholder={"One per line\n42-page PDF\nFigma source file"} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="thumb">Image URL</Label>
                <Input id="thumb" value={p.thumbnail_url ?? ""} placeholder="https://..." onChange={(e) => set("thumbnail_url", e.target.value)} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Delivery</CardTitle>
              <CardDescription>What the buyer gets after paying. Access links are emailed and shown on the success page.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Select value={p.delivery} onValueChange={(v) => set("delivery", v as AdminProduct["delivery"])}>
                <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="file">A file to download</SelectItem>
                  <SelectItem value="url">A private link (course, Notion, Drive...)</SelectItem>
                  <SelectItem value="license">A license key only</SelectItem>
                </SelectContent>
              </Select>
              {p.delivery === "file" && (
                isNew ? (
                  <p className="text-sm text-muted-foreground">Save the product first, then upload its file here.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-4">
                    {p.file ? (
                      <div className="text-sm"><div className="font-medium">{p.file.file_name}</div><div className="text-xs text-muted-foreground">{(p.file.size_bytes / 1048576).toFixed(2)} MB</div></div>
                    ) : <div className="text-sm text-muted-foreground">No file yet.</div>}
                    <input ref={fileRef} type="file" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => fileRef.current?.click()}><FileUp /> {p.file ? "Replace" : "Upload"}</Button>
                  </div>
                )
              )}
              {p.delivery === "url" && (
                <div className="space-y-2">
                  <Label htmlFor="ext">Private link</Label>
                  <Input id="ext" value={p.external_url ?? ""} placeholder="https://..." onChange={(e) => set("external_url", e.target.value)} />
                  <p className="text-xs text-muted-foreground">Never shown on the store page. Buyers are redirected to it from their access link, which counts toward the download limit.</p>
                </div>
              )}
              {p.delivery !== "license" && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label>Downloads per order</Label><Input type="number" min={1} max={1000} value={p.download_limit} onChange={(e) => set("download_limit", Number(e.target.value) || 1)} /></div>
                  <div className="space-y-2"><Label>Access for (days)</Label><Input type="number" min={1} max={3650} value={p.download_days} onChange={(e) => set("download_days", Number(e.target.value) || 1)} /></div>
                </div>
              )}
              <div className="flex items-center justify-between rounded-lg border p-4">
                <div><div className="text-sm font-medium">Issue a license key</div><div className="text-xs text-muted-foreground">For software and templates. Your app checks keys with the license API.</div></div>
                <Switch checked={p.license_enabled || p.delivery === "license"} disabled={p.delivery === "license"} onCheckedChange={(v) => set("license_enabled", v)} />
              </div>
              {(p.license_enabled || p.delivery === "license") && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label>Activations per key</Label><Input type="number" min={1} value={p.license_max_activations} onChange={(e) => set("license_max_activations", Number(e.target.value) || 1)} /></div>
                  <div className="space-y-2"><Label>Valid for (days, empty = forever)</Label><Input type="number" min={1} value={p.license_days ?? ""} onChange={(e) => set("license_days", e.target.value ? Number(e.target.value) : null)} /></div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle className="text-base">Pricing</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-2"><Label>Price</Label><Input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
                <div className="space-y-2"><Label>Currency</Label><Input value={p.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toLowerCase())} /></div>
              </div>
              <div className="space-y-2"><Label>Compare-at price</Label><Input inputMode="decimal" placeholder="Optional, shown struck through" value={compare} onChange={(e) => setCompare(e.target.value)} /></div>
              <p className="text-xs text-muted-foreground">{priceMinor === 0 ? "Free: buyers only leave their email." : priceMinor && !Number.isNaN(priceMinor) ? `Buyers pay ${money(priceMinor, p.currency)}.` : ""}</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">Visibility</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Select value={p.status} onValueChange={(v) => set("status", v as AdminProduct["status"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft: hidden</SelectItem>
                  <SelectItem value="active">Active: on sale</SelectItem>
                  <SelectItem value="archived">Archived: hidden, kept for orders</SelectItem>
                </SelectContent>
              </Select>
              <div className="space-y-2"><Label>Sort order</Label><Input type="number" value={p.sort_order} onChange={(e) => set("sort_order", Number(e.target.value) || 0)} /></div>
              {!isNew && p.status === "active" && <a className="block text-sm text-primary hover:underline" href={`/store/${p.slug}`} target="_blank">Open product page ↗</a>}
            </CardContent>
          </Card>
          <div className="flex gap-2">
            <Button className="flex-1" disabled={busy || !p.name || !p.slug} onClick={save}>{isNew ? "Create product" : "Save changes"}</Button>
            {!isNew && <Button variant="outline" size="icon" onClick={remove} aria-label="Delete product"><Trash2 /></Button>}
          </div>
        </div>
      </div>
    </div>
  )
}
