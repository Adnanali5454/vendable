import { NextResponse } from "next/server"
import { accessCheck, consumeDownload, getOrderByToken } from "@/lib/orders"
import { readProductFile } from "@/lib/products"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

function contentDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

/** GET /download/:token/file: deliver the purchase and count one download. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const order = await getOrderByToken(token)
  if (!order) return NextResponse.json({ error: "Download link not found." }, { status: 404 })
  const check = accessCheck(order)
  if (!check.ok) return NextResponse.json({ error: check.reason }, { status: check.status })

  if (order.delivery === "url") {
    if (!order.external_url) return NextResponse.json({ error: "This product has no link yet." }, { status: 404 })
    if (!(await consumeDownload(order.id))) return NextResponse.json({ error: "The download limit has been reached." }, { status: 429 })
    return NextResponse.redirect(order.external_url, 303)
  }
  if (!order.product_id || !order.has_file) return NextResponse.json({ error: "The file for this product is not available." }, { status: 404 })
  const file = await readProductFile(order.product_id)
  if (!file) return NextResponse.json({ error: "The file for this product is not available." }, { status: 404 })
  if (!(await consumeDownload(order.id))) return NextResponse.json({ error: "The download limit has been reached." }, { status: 429 })

  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.content_type || "application/octet-stream",
      "Content-Length": String(file.data.length),
      "Content-Disposition": contentDisposition(file.file_name),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  })
}
