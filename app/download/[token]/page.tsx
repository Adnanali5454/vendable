import type { Metadata } from "next"
import { notFound } from "next/navigation"
import { CheckCircle2, Download, ExternalLink } from "lucide-react"
import StoreLayout from "@/app/store/layout"
import { CopyButton } from "@/components/store/copy-button"
import { LostLinkForm } from "@/components/store/lost-link-form"
import { Button } from "@/components/ui/button"
import { accessCheck, getOrderByToken } from "@/lib/orders"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Your purchase", robots: { index: false, follow: false }, referrer: "no-referrer" }

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ new?: string }> }

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "long" })

/** The buyer's private page: the access token in the URL is the only credential, so it is never indexed or sent as a referrer. */
export default async function AccessPage({ params, searchParams }: Props) {
  const order = await getOrderByToken((await params).token)
  if (!order) notFound()
  const fresh = (await searchParams).new === "1"
  const access = accessCheck(order)
  const delivery = order.delivery ?? "file"
  const left = Math.max(0, order.download_limit - order.download_count)
  const fileHref = `/download/${order.download_token}/file`

  return (
    <StoreLayout>
      <div className="mx-auto max-w-xl">
        {fresh && order.status === "completed" && (
          <div className="mb-8 flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
            <div><div className="font-medium">Thank you for your purchase.</div><div className="text-sm">A receipt with this page's link is on its way to {order.customer_email}. Bookmark this page to come back later.</div></div>
          </div>
        )}
        <div className="text-sm text-muted-foreground">Order {order.order_number}</div>
        <h1 className="mt-1 text-2xl font-semibold">{order.product_name}</h1>

        {!access.ok && order.status !== "completed" ? (
          <p className="mt-6 rounded-lg bg-muted p-4 text-sm">{access.reason}</p>
        ) : (
          <div className="mt-8 grid gap-6">
            {order.license_key && order.status === "completed" && (
              <section className="rounded-xl border p-5">
                <div className="text-sm font-medium">Your license key</div>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <code className="select-all rounded-md bg-muted px-3 py-2 font-mono text-sm">{order.license_key}</code>
                  <CopyButton value={order.license_key} />
                </div>
              </section>
            )}
            {delivery !== "license" && (
              <section className="rounded-xl border p-5">
                <div className="text-sm font-medium">{delivery === "url" ? "Your access link" : "Your download"}</div>
                {access.ok ? (
                  <>
                    <Button asChild size="lg" className="mt-3">
                      <a href={fileHref} rel="noreferrer">{delivery === "url" ? <><ExternalLink /> Open</> : <><Download /> Download</>}</a>
                    </Button>
                    <p className="mt-3 text-xs text-muted-foreground">
                      {left} of {order.download_limit} {delivery === "url" ? "opens" : "downloads"} left
                      {order.download_expires_at ? `, until ${dateFmt.format(new Date(order.download_expires_at))}` : ""}.
                    </p>
                  </>
                ) : <p className="mt-3 text-sm text-muted-foreground">{access.reason}</p>}
              </section>
            )}
          </div>
        )}

        <section className="mt-12 border-t pt-8">
          <div className="text-sm font-medium">Lost a link to an older purchase?</div>
          <p className="mb-3 mt-1 text-sm text-muted-foreground">We email every access link for an address to that address.</p>
          <LostLinkForm />
        </section>
      </div>
    </StoreLayout>
  )
}
