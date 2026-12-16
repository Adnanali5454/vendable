import { NextResponse } from "next/server"
import { cronAuthorized } from "@/lib/cron-auth"
import { expireStaleOrders } from "@/lib/orders"

export const dynamic = "force-dynamic"

/** Mark abandoned checkouts (pending for over 24 hours) as expired. Call hourly or daily with Authorization: Bearer $CRON_SECRET. */
async function handle(request: Request) {
  if (!cronAuthorized(request.headers.get("authorization"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const expired = await expireStaleOrders(24)
  return NextResponse.json({ ok: true, expired })
}
export const GET = handle
export const POST = handle
