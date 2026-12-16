import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { isUuid, parseBody } from "@/lib/http"
import { deleteProduct, getProduct, ProductInput, productProblems, readinessIssues, SlugTakenError, updateProduct } from "@/lib/products"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const product = await getProduct(id)
  if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ product, issues: readinessIssues(product, Boolean(product.file)) })
}

export async function PUT(request: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = await parseBody(request, ProductInput)
  if ("error" in body) return body.error
  const problem = productProblems(body.data)
  if (problem) return NextResponse.json({ error: problem }, { status: 400 })
  try {
    const product = await updateProduct(id, body.data)
    if (!product) return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ product, issues: readinessIssues(product, Boolean(product.file)) })
  } catch (err) {
    if (err instanceof SlugTakenError) return NextResponse.json({ error: err.message }, { status: 409 })
    return serverError(err, { tag: "admin-product" })
  }
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  try {
    const result = await deleteProduct(id)
    if (result === "missing") return NextResponse.json({ error: "Not found" }, { status: 404 })
    return NextResponse.json({ result })
  } catch (err) {
    return serverError(err, { tag: "admin-product" })
  }
}
