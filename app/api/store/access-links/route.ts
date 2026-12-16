import { NextResponse } from "next/server"
import { z } from "zod"
import { Email, parseBody } from "@/lib/http"
import { emailAccessLinks } from "@/lib/orders"
import { getClientIp, rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

const Body = z.object({ email: Email })
const DONE = { ok: true, message: "If there are orders for this address, we have emailed the links." }

/** POST /api/store/access-links: "I lost my download link". Always answers the same, so it reveals nothing about who bought what. */
export async function POST(request: Request) {
  const ipLimit = await rateLimit(`links-ip:${getClientIp(request)}`, 5, 60 * 60 * 1000)
  if (!ipLimit.success) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429 })
  const body = await parseBody(request, Body)
  if ("error" in body) return body.error
  const addrLimit = await rateLimit(`links-addr:${body.data.email.toLowerCase()}`, 3, 60 * 60 * 1000)
  if (!addrLimit.success) return NextResponse.json(DONE)
  try {
    await emailAccessLinks(body.data.email)
  } catch (err) {
    console.error("[access-links]", err)
  }
  return NextResponse.json(DONE)
}
