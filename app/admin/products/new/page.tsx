"use client"
import Link from "next/link"
import { PageHeader } from "@/components/app/page-header"
import { EMPTY_PRODUCT, ProductForm } from "@/components/app/product-form"

export default function NewProduct() {
  return (
    <>
      <Link href="/admin/products" className="text-sm text-muted-foreground hover:text-foreground">← Products</Link>
      <PageHeader title="New product" />
      <ProductForm initial={EMPTY_PRODUCT} />
    </>
  )
}
