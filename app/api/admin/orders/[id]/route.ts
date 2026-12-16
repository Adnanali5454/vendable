import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { isUuid } from "@/lib/http"
import { getOrder } from "@/lib/orders"
import { downloadUrl } from "@/lib/emails"

export const dynamic = "force-dynamic"

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const order = await getOrder(id)
  if (!order) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const { download_token, ...rest } = order
  return NextResponse.json({ order: { ...rest, access_url: order.status === "completed" ? downloadUrl(download_token) : null } })
}
