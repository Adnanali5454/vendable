import type { Product } from "@/lib/products"

/** What the storefront may see. Never the delivery URL or file details. */
export function publicProduct(p: Product) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    tagline: p.tagline,
    description: p.description,
    price_cents: p.price_cents,
    compare_at_cents: p.compare_at_cents,
    currency: p.currency,
    thumbnail_url: p.thumbnail_url,
    features: p.features,
    delivery: p.delivery,
    license: p.license_enabled ? { max_activations: p.license_max_activations, days: p.license_days } : null,
    download_limit: p.download_limit,
    download_days: p.download_days,
  }
}
export type PublicProduct = ReturnType<typeof publicProduct>
