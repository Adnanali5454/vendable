import { NextResponse } from "next/server"
import { z } from "zod"
import { requireAdmin } from "@/lib/admin-auth"
import { isUuid, parseBody } from "@/lib/http"
import { getLicenseActivations, setLicenseStatus } from "@/lib/licenses"

export const dynamic = "force-dynamic"
type Ctx = { params: Promise<{ id: string }> }

/** GET: the key's activations. PATCH { status: "active" | "revoked" }. */
export async function GET(_req: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  return NextResponse.json({ activations: await getLicenseActivations(id) })
}

export async function PATCH(request: Request, { params }: Ctx) {
  const denied = await requireAdmin()
  if (denied) return denied
  const { id } = await params
  if (!isUuid(id)) return NextResponse.json({ error: "Not found" }, { status: 404 })
  const body = await parseBody(request, z.object({ status: z.enum(["active", "revoked"]) }).strict())
  if ("error" in body) return body.error
  return (await setLicenseStatus(id, body.data.status)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Not found" }, { status: 404 })
}
