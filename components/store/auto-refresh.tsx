"use client"
import { useEffect } from "react"
import { useRouter } from "next/navigation"

/** Re-renders the server page every few seconds, for at most two minutes. */
export function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter()
  useEffect(() => {
    const started = Date.now()
    const t = setInterval(() => {
      if (Date.now() - started > 120_000) return clearInterval(t)
      router.refresh()
    }, seconds * 1000)
    return () => clearInterval(t)
  }, [router, seconds])
  return null
}
