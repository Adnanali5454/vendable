"use client"
import Link from "next/link"
import { usePathname } from "next/navigation"

import { cn } from "@/lib/utils"

const LINKS = [
  { href: "/admin", label: "Overview", match: (p: string) => p === "/admin" },
  { href: "/admin/products", label: "Products", match: (p: string) => p.startsWith("/admin/products") },
  { href: "/admin/orders", label: "Orders", match: (p: string) => p.startsWith("/admin/orders") },
  { href: "/admin/discounts", label: "Discounts", match: (p: string) => p.startsWith("/admin/discounts") },
  { href: "/admin/licenses", label: "Licenses", match: (p: string) => p.startsWith("/admin/licenses") },
]

export function AdminNav() {
  const pathname = usePathname() ?? ""
  if (pathname.startsWith("/admin/login")) return null
  return (
    <nav className="flex items-center gap-1 overflow-x-auto text-sm">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className={cn(
            "rounded-md px-3 py-1.5 text-muted-foreground transition-colors hover:text-foreground",
            l.match(pathname) && "bg-muted font-medium text-foreground",
          )}
        >
          {l.label}
        </Link>
      ))}
      <Link href="/store" target="_blank" className="rounded-md px-3 py-1.5 text-muted-foreground hover:text-foreground">
        View store ↗
      </Link>
    </nav>
  )
}
