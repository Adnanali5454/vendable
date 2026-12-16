import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { Check } from "lucide-react"
import { BuyBox } from "@/components/store/buy-box"
import { RichText } from "@/components/store/rich-text"
import { formatMoney } from "@/lib/money"
import { getProduct, readinessIssues, type Product } from "@/lib/products"

export const dynamic = "force-dynamic"
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ cancelled?: string }> }

async function load(slug: string): Promise<Product | null> {
  const p = await getProduct(slug)
  return p && p.status === "active" ? p : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await load((await params).slug)
  if (!p) return { title: "Not found" }
  return { title: p.name, description: p.tagline || undefined, openGraph: { title: p.name, description: p.tagline || undefined, images: p.thumbnail_url ? [p.thumbnail_url] : undefined } }
}

function deliveryNote(p: Product): string {
  if (p.delivery === "url") return "You get a private access link right after paying."
  if (p.delivery === "license") return "You get your license key right after paying."
  return `Instant download, up to ${p.download_limit} times within ${p.download_days} days.`
}

export default async function ProductPage({ params, searchParams }: Props) {
  const p = await load((await params).slug)
  if (!p) notFound()
  const { cancelled } = await searchParams
  const sellable = readinessIssues(p, Boolean(p.file)).length === 0

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
      <div className="min-w-0">
        {p.thumbnail_url && <img src={p.thumbnail_url} alt="" className="mb-8 aspect-[16/9] w-full rounded-xl border object-cover" />}
        <h1 className="text-3xl font-semibold tracking-tight">{p.name}</h1>
        {p.tagline && <p className="mt-2 text-lg text-muted-foreground">{p.tagline}</p>}
        {p.features.length > 0 && (
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {p.features.map((f) => <li key={f} className="flex gap-2 text-sm"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{f}</li>)}
          </ul>
        )}
        {p.description && <div className="mt-8"><RichText text={p.description} /></div>}
      </div>
      <aside className="lg:sticky lg:top-6 lg:self-start">
        <div className="rounded-xl border bg-card p-6 shadow-sm">
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-semibold">{p.price_cents === 0 ? "Free" : formatMoney(p.price_cents, p.currency)}</span>
            {p.compare_at_cents && p.compare_at_cents > p.price_cents && <span className="text-muted-foreground line-through">{formatMoney(p.compare_at_cents, p.currency)}</span>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{deliveryNote(p)}</p>
          {p.license_enabled && <p className="mt-1 text-sm text-muted-foreground">License for {p.license_max_activations} {p.license_max_activations === 1 ? "device" : "devices"}{p.license_days ? `, valid ${p.license_days} days` : ""}.</p>}
          {cancelled && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Checkout was cancelled. You have not been charged.</p>}
          <div className="mt-5">
            {sellable ? <BuyBox slug={p.slug} free={p.price_cents === 0} /> : <p className="text-sm text-muted-foreground">Not available for purchase right now.</p>}
          </div>
        </div>
      </aside>
    </div>
  )
}
