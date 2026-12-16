import { NextResponse } from "next/server"
import { z } from "zod"
import { requireAdmin } from "@/lib/admin-auth"
import { deleteDiscount, setDiscountActive } from "@/lib/discounts"
import { isUuid, parseBody } from "@/lib/http"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = await parseBody(request, z.object({ active: z.boolean() }).strict())
  if ("error" in body) return body.error
  const discount = await setDiscountActive(id, body.data.active)
  return discount ? NextResponse.json({ discount }) : NextResponse.json({ error: "Not found" }, { status: 404 })
}

export async function DELETE(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id) || !(await deleteDiscount(id))) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ ok: true })
}
