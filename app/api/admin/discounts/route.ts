import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { CodeTakenError, createDiscount, DiscountInput, listDiscounts } from "@/lib/discounts"
import { parseBody } from "@/lib/http"

export const dynamic = "force-dynamic"

export async function GET() {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    return NextResponse.json({ discounts: await listDiscounts() })
  } catch (err) {
    return serverError(err, { tag: "admin-discounts" })
  }
}

export async function POST(request: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  const body = await parseBody(request, DiscountInput)
  if ("error" in body) return body.error
  try {
    return NextResponse.json({ discount: await createDiscount(body.data) }, { status: 201 })
  } catch (err) {
    if (err instanceof CodeTakenError) return NextResponse.json({ error: err.message }, { status: 409 })
    if ((err as { code?: string })?.code === "23503") return NextResponse.json({ error: "That product does not exist." }, { status: 400 })
    return serverError(err, { tag: "admin-discounts" })
  }
}
