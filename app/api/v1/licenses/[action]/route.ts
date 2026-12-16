import { NextResponse } from "next/server"
import { z } from "zod"
import { serverError } from "@/lib/api-response"
import { parseBody } from "@/lib/http"
import { activateLicense, deactivateLicense, publicLicense, validateLicense } from "@/lib/licenses"
import { getClientIp, rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"

const Body = z.object({
  license_key: z.string().trim().min(8).max(64),
  instance: z.string().trim().min(1).max(200).optional(),
  label: z.string().trim().max(200).optional().nullable(),
})

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: CORS })

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS })
}

/**
 * POST /api/v1/licenses/validate | activate | deactivate
 * Body: { license_key, instance?, label? }. `instance` is required to activate or deactivate.
 * Your software calls this; no API key is needed because the license key is the credential.
 */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params
  if (!["validate", "activate", "deactivate"].includes(action)) return json({ error: "Unknown action" }, 404)
  const limit = await rateLimit(`license:${getClientIp(request)}`, 60, 10 * 60 * 1000)
  if (!limit.success) return json({ error: "Too many requests" }, 429)
  const body = await parseBody(request, Body)
  if ("error" in body) {
    const res = body.error
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v)
    return res
  }
  const { license_key, instance, label } = body.data
  try {
    if (action === "validate") {
      const r = await validateLicense(license_key, instance)
      if (!r.valid) return json({ valid: false, code: r.code, error: r.message })
      return json({ valid: true, license: publicLicense(r.license), instance_active: r.instanceActive })
    }
    if (!instance) return json({ error: "instance is required" }, 400)
    if (action === "activate") {
      const r = await activateLicense(license_key, instance, label)
      if (!r.ok) return json({ activated: false, code: r.code, error: r.message }, r.code === "limit_reached" ? 409 : 200)
      return json({ activated: true, already_active: r.already, license: publicLicense(r.license) })
    }
    const r = await deactivateLicense(license_key, instance)
    return json(r.ok ? { deactivated: true } : { deactivated: false, error: r.message })
  } catch (err) {
    return serverError(err, { tag: "license-api" })
  }
}
