import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { parseBody } from "@/lib/http"
import { createProduct, listProducts, ProductInput, productProblems, SlugTakenError } from "@/lib/products"

export const dynamic = "force-dynamic"

export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    return NextResponse.json({ products: await listProducts({ status: "all" }) })
  } catch (err) {
    return serverError(err, { tag: "admin-products" })
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await parseBody(request, ProductInput)
  if ("error" in body) return body.error
  const problem = productProblems(body.data)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })
  try {
    return NextResponse.json({ product: await createProduct(body.data) }, { status: 201 })
  } catch (err) {
    if (err instanceof SlugTakenError) return NextResponse.json({ error: err.message }, { status: 409 })
    return serverError(err, { tag: "admin-products" })
  }
}
