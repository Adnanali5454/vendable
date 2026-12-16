"use client"
import Link from "next/link"
import { use, useEffect, useState } from "react"

import { api, money } from "@/components/app/api"
import { PageHeader } from "@/components/app/page-header"
import { ProductForm, type AdminProduct } from "@/components/app/product-form"
import { StatusBadge } from "@/components/app/status-badge"
import { Skeleton } from "@/components/ui/skeleton"

export default function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const [data, setData] = useState<{ product: AdminProduct; issues: string[] } | null>(null)
  const [error, setError] = useState("")
  useEffect(() => { api(`/api/admin/products/${id}`).then(setData).catch((e) => setError(e.message)) }, [id])

  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!data) return <Skeleton className="h-96" />
  const p = data.product
  return (
    <>
      <Link href="/admin/products" className="text-sm text-muted-foreground hover:text-foreground">← Products</Link>
      <PageHeader
        title={p.name}
        description={`${p.sales_count ?? 0} sales · ${money(p.revenue_cents ?? 0, p.currency)} revenue`}
        actions={<StatusBadge status={p.status} />}
      />
      <ProductForm initial={p} issues={data.issues} />
    </>
  )
}
