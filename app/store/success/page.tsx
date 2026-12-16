import type { Metadata } from "next"
import { notFound, redirect } from "next/navigation"
import { AutoRefresh } from "@/components/store/auto-refresh"
import { confirmBySessionId, getOrderByToken } from "@/lib/orders"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Thank you", robots: { index: false, follow: false }, referrer: "no-referrer" }

type Props = { searchParams: Promise<{ session_id?: string; order?: string }> }

/**
 * Where Stripe (or a free checkout) sends the buyer. Confirms the payment straight
 * with Stripe if the webhook has not arrived yet, then moves on to the private access page.
 */
export default async function SuccessPage({ searchParams }: Props) {
  const { session_id, order: token } = await searchParams
  if (token) {
    const order = await getOrderByToken(token)
    if (!order) notFound()
    redirect(`/download/${order.download_token}?new=1`)
  }
  if (!session_id) notFound()
  const order = await confirmBySessionId(session_id)
  if (!order) notFound()
  if (order.status === "completed") redirect(`/download/${order.download_token}?new=1`)

  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <AutoRefresh seconds={4} />
      <div className="mx-auto mb-6 size-10 animate-spin rounded-full border-4 border-muted border-t-primary" />
      <h1 className="text-2xl font-semibold">Confirming your payment</h1>
      <p className="mt-3 text-muted-foreground">
        {order.status === "pending"
          ? "This usually takes a few seconds. This page refreshes by itself, and your receipt with the access link is on its way by email."
          : "This checkout did not complete. You have not been charged."}
      </p>
    </div>
  )
}
