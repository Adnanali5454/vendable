import type { Metadata } from "next"
import Link from "next/link"
import { storeName } from "@/lib/site"

export function generateMetadata(): Metadata {
  return { title: { default: storeName(), template: `%s · ${storeName()}` } }
}

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  const name = storeName()
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <Link href="/store" className="text-base font-semibold tracking-tight">{name}</Link>
          <Link href="/download/lost" className="text-sm text-muted-foreground hover:text-foreground">Find my purchase</Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">{children}</main>
      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-5 py-6 text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} {name}</span>
          <span>Payments are processed securely by Stripe.</span>
        </div>
      </footer>
    </div>
  )
}
