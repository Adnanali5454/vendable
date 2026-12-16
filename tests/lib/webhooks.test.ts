import crypto from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { sendStoreWebhook, signWebhookBody, webhookTargets } from "@/lib/webhooks"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("webhook targets", () => {
  it("reads one or several http(s) URLs and drops anything else", () => {
    vi.stubEnv("STORE_WEBHOOK_URL", " https://a.example/hook , ftp://nope, http://b.example/x ,,")
    expect(webhookTargets()).toEqual(["https://a.example/hook", "http://b.example/x"])
  })

  it("is empty when unset", () => {
    vi.stubEnv("STORE_WEBHOOK_URL", "")
    expect(webhookTargets()).toEqual([])
  })
})

describe("signing", () => {
  it("is a sha256 HMAC of the exact body", () => {
    const body = JSON.stringify({ a: 1 })
    const expected = "sha256=" + crypto.createHmac("sha256", "s3cret").update(body).digest("hex")
    expect(signWebhookBody(body, "s3cret")).toBe(expected)
  })
})

describe("sending", () => {
  it("does nothing without a target", async () => {
    vi.stubEnv("STORE_WEBHOOK_URL", "")
    const fetchMock = vi.fn()
    vi.stubGlobal("fetch", fetchMock)
    await sendStoreWebhook("order.completed", { order_number: "ORD-1" })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("posts a signed JSON envelope to every target", async () => {
    vi.stubEnv("STORE_WEBHOOK_URL", "https://a.example/hook,https://b.example/hook")
    vi.stubEnv("STORE_WEBHOOK_SECRET", "topsecret")
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal("fetch", fetchMock)
    await sendStoreWebhook("order.refunded", { order_number: "ORD-2" })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://a.example/hook")
    const headers = init.headers as Record<string, string>
    const body = JSON.parse(String(init.body))
    expect(body.event).toBe("order.refunded")
    expect(body.data).toEqual({ order_number: "ORD-2" })
    expect(headers["X-Vendable-Event"]).toBe("order.refunded")
    expect(headers["X-Vendable-Signature"]).toBe(signWebhookBody(String(init.body), "topsecret"))
  })

  it("sends no signature header without a secret", async () => {
    vi.stubEnv("STORE_WEBHOOK_URL", "https://a.example/hook")
    vi.stubEnv("STORE_WEBHOOK_SECRET", "")
    const fetchMock = vi.fn(async () => new Response("ok"))
    vi.stubGlobal("fetch", fetchMock)
    await sendStoreWebhook("order.completed", {})
    const headers = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>
    expect(headers["X-Vendable-Signature"]).toBeUndefined()
  })

  it("never throws when a receiver fails or is unreachable", async () => {
    vi.stubEnv("STORE_WEBHOOK_URL", "https://down.example/hook,https://error.example/hook")
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("down")) throw new Error("ECONNREFUSED")
        return new Response("boom", { status: 500 })
      }),
    )
    await expect(sendStoreWebhook("order.completed", {})).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledTimes(2)
    warn.mockRestore()
  })
})
