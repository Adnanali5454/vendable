import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { isUuid } from "@/lib/http"
import { removeActivation } from "@/lib/licenses"

export const dynamic = "force-dynamic"

/** Free a seat on the customer's behalf. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string; aid: string }> }) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id, aid } = await params
  if (!isUuid(id) || !isUuid(aid) || !(await removeActivation(id, aid))) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ ok: true })
}
