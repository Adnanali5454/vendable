import Link from "next/link"
import { formatMoney } from "@/lib/money"
import { listProducts, readinessIssues } from "@/lib/products"
import { storeName } from "@/lib/site"

export const dynamic = "force-dynamic"

export default async function StorePage() {
  const products = (await listProducts({ status: "active" })).filter((p) => readinessIssues(p, Boolean(p.file)).length === 0)
  return (
    <>
      <div className="mb-10 max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{storeName()}</h1>
        <p className="mt-3 text-muted-foreground">Digital products, delivered the moment you pay.</p>
      </div>
      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed p-12 text-center text-sm text-muted-foreground">Nothing for sale yet. Check back soon.</div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => (
            <Link key={p.id} href={`/store/${p.slug}`} className="group flex flex-col overflow-hidden rounded-xl border bg-card transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="aspect-[16/10] bg-muted">
                {p.thumbnail_url
                  ? <img src={p.thumbnail_url} alt="" className="size-full object-cover" loading="lazy" />
                  : <div className="flex size-full items-center justify-center text-3xl font-semibold text-muted-foreground/40">{p.name.slice(0, 1)}</div>}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-5">
                <div className="font-semibold group-hover:text-primary">{p.name}</div>
                {p.tagline && <div className="line-clamp-2 text-sm text-muted-foreground">{p.tagline}</div>}
                <div className="mt-auto flex items-baseline gap-2 pt-3">
                  <span className="font-semibold">{p.price_cents === 0 ? "Free" : formatMoney(p.price_cents, p.currency)}</span>
                  {p.compare_at_cents && p.compare_at_cents > p.price_cents && <span className="text-sm text-muted-foreground line-through">{formatMoney(p.compare_at_cents, p.currency)}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}
