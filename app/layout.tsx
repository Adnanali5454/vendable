import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: process.env.NEXT_PUBLIC_STORE_NAME || "Vendable",
  description: "Digital products, delivered the moment you pay.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">{children}</body>
    </html>
  )
}
