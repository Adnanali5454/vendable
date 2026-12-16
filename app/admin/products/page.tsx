"use client"
import Link from "next/link"
import { useEffect, useState } from "react"
import { FileText, KeyRound, Link2, Plus } from "lucide-react"

import { api, money } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import type { AdminProduct } from "@/components/app/product-form"
import { StatusBadge } from "@/components/app/status-badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

const DELIVERY = { file: { icon: FileText, label: "File" }, url: { icon: Link2, label: "Link" }, license: { icon: KeyRound, label: "License" } }

export default function Products() {
  const [products, setProducts] = useState<AdminProduct[] | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { api<{ products: AdminProduct[] }>("/api/admin/products").then((r) => setProducts(r.products)).catch((e) => setError(e.message)) }, [])

  return (
    <>
      <PageHeader title="Products" description="Everything you sell. Drafts and archived products stay off the store." actions={<Button asChild><Link href="/admin/products/new"><Plus /> New product</Link></Button>} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!products && !error && <Skeleton className="h-64" />}
      {products && products.length === 0 && (
        <Card className="p-10 text-center">
          <p className="font-medium">No products yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Create one, upload its file and set it active to start selling.</p>
          <Button className="mt-4" asChild><Link href="/admin/products/new">Create your first product</Link></Button>
        </Card>
      )}
      {products && products.length > 0 && (
        <Card className="divide-y">
          {products.map((p) => {
            const D = DELIVERY[p.delivery]
            const missingFile = p.delivery === "file" && !p.file
            return (
              <Link key={p.id} href={`/admin/products/${p.id}`} className="flex flex-wrap items-center gap-4 p-4 transition-colors hover:bg-muted/40">
                <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {p.thumbnail_url && /^https?:/.test(p.thumbnail_url) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.thumbnail_url} alt="" className="size-full object-cover" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><span className="truncate font-medium">{p.name}</span><StatusBadge status={p.status} /></div>
                  <div className="mt-0.5 flex items-center gap-3 text-xs text-muted-foreground">
                    <span>/store/{p.slug}</span>
                    <span className="flex items-center gap-1"><D.icon className="size-3" /> {D.label}{p.license_enabled && p.delivery !== "license" ? " + key" : ""}</span>
                    {missingFile && <span className="text-amber-600">No file uploaded</span>}
                  </div>
                </div>
                <div className="text-right text-sm">
                  <div className="font-medium">{p.price_cents === 0 ? "Free" : money(p.price_cents, p.currency)}</div>
                  <div className="text-xs text-muted-foreground">{p.sales_count ?? 0} sold · {money(p.revenue_cents ?? 0, p.currency)}</div>
                </div>
              </Link>
            )
          })}
        </Card>
      )}
    </>
  )
}
