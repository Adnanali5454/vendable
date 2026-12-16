"use client"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function LostLinkForm() {
  const [email, setEmail] = useState("")
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const res = await fetch("/api/store/access-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) })
      const data = await res.json().catch(() => ({}))
      setMsg(res.ok ? { ok: true, text: data.message } : { ok: false, text: data.error || "Something went wrong." })
    } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="flex gap-2">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="The email you bought with" aria-label="Email" />
        <Button type="submit" disabled={busy}>Email my links</Button>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? "text-emerald-700" : "text-destructive"}`}>{msg.text}</p>}
    </form>
  )
}
