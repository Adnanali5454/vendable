import type { Metadata } from "next"
import StoreLayout from "@/app/store/layout"
import { LostLinkForm } from "@/components/store/lost-link-form"

export const metadata: Metadata = { title: "Find my purchase" }

export default function LostPage() {
  return (
    <StoreLayout>
      <div className="mx-auto max-w-md py-10">
        <h1 className="text-2xl font-semibold">Find my purchase</h1>
        <p className="mt-2 text-muted-foreground">Enter the email you used at checkout. We send every access link for that address to that inbox, and nowhere else.</p>
        <div className="mt-6"><LostLinkForm /></div>
      </div>
    </StoreLayout>
  )
}
