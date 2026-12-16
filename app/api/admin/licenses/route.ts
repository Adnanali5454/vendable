import { NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { serverError } from "@/lib/api-response"
import { listLicenses } from "@/lib/licenses"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const denied = await requireAdmin()
  if (denied) return denied
  try {
    const q = new URL(request.url).searchParams.get("q") || undefined
    return NextResponse.json({ licenses: await listLicenses({ q }) })
  } catch (err) {
    return serverError(err, { tag: "admin-licenses" })
  }
}
