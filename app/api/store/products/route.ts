import { NextResponse } from "next/server"
import { serverError } from "@/lib/api-response"
import { listProducts } from "@/lib/products"
import { publicProduct } from "@/lib/public-product"

export const dynamic = "force-dynamic"

/** GET /api/store/products: the active catalogue. */
export async function GET() {
  try {
    const products = await listProducts({ status: "active" })
    return NextResponse.json({ products: products.map(publicProduct) })
  } catch (err) {
    return serverError(err, { tag: "store-products" })
  }
}
