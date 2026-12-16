import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { RichText } from "@/components/store/rich-text"
import { downloadUrl, renderAccessReminder, renderReceipt, type ReceiptData } from "@/lib/emails"

afterEach(() => vi.unstubAllEnvs())

const data = (over: Partial<ReceiptData> = {}): ReceiptData => ({
  orderNumber: "ORD-261216-ABCDE", productName: "Starter Kit", customerName: "Ada", amountCents: 3920, discountCents: 980,
  currency: "usd", downloadToken: "tok_abcdefghijklmnopqrstuvwxyz", downloadLimit: 5, downloadExpiresAt: "2027-01-15T00:00:00Z",
  delivery: "file", licenseKey: null, ...over,
})

describe("receipt", () => {
  it("links to the private access page on the public origin", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://shop.example/")
    const r = renderReceipt(data())
    expect(downloadUrl("abc")).toBe("https://shop.example/download/abc")
    expect(r.html).toContain("https://shop.example/download/tok_abcdefghijklmnopqrstuvwxyz")
    expect(r.text).toContain("Access: https://shop.example/download/tok_abcdefghijklmnopqrstuvwxyz")
    expect(r.subject).toBe("Your order ORD-261216-ABCDE: Starter Kit")
  })
  it("shows the discount and the total", () => {
    const r = renderReceipt(data())
    expect(r.text).toContain("Discount: −$9.80")
    expect(r.text).toContain("Total: $39.20")
  })
  it("includes the license key, and no download button for license-only products", () => {
    const r = renderReceipt(data({ delivery: "license", licenseKey: "VND-AAAA-BBBB-CCCC-DDDD" }))
    expect(r.html).toContain("VND-AAAA-BBBB-CCCC-DDDD")
    expect(r.text).toContain("License key: VND-AAAA-BBBB-CCCC-DDDD")
    expect(r.text).not.toContain("Access:")
  })
  it("escapes everything a buyer or admin typed", () => {
    const r = renderReceipt(data({ customerName: "<img src=x onerror=alert(1)>", productName: `"><script>x()</script>` }))
    expect(r.html).not.toContain("<script>")
    expect(r.html).not.toContain("<img src=x")
    expect(r.html).toContain("&lt;img")
  })
  it("ignores an accent colour that is not a hex code", () => {
    vi.stubEnv("NEXT_PUBLIC_ACCENT_COLOR", "red;background:url(x)")
    expect(renderReceipt(data()).html).toContain("background:#4f46e5")
  })
})

describe("access reminder", () => {
  it("lists every order with its own link", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://shop.example")
    const m = renderAccessReminder([
      { order_number: "ORD-1", product_name: "A", download_token: "t1", delivery: "file" },
      { order_number: "ORD-2", product_name: "B", download_token: "t2", delivery: "url" },
    ])
    expect(m.text).toContain("A (ORD-1): https://shop.example/download/t1")
    expect(m.text).toContain("B (ORD-2): https://shop.example/download/t2")
  })
})

describe("product description renderer", () => {
  it("renders the supported subset", () => {
    const html = renderToStaticMarkup(RichText({ text: "## What you get\n\n- **Fast** setup\n- [Docs](https://docs.example)\n\nLine one\nline two" }))
    expect(html).toContain("<h2")
    expect(html).toContain("<li>")
    expect(html).toContain("<strong")
    expect(html).toContain('href="https://docs.example"')
    expect(html).toContain("<br/>")
  })
  it("never turns text into markup or unsafe links", () => {
    const html = renderToStaticMarkup(RichText({ text: `<script>alert(1)</script>\n\n[click](javascript:alert(1))` }))
    expect(html).not.toContain("<script>")
    expect(html).not.toContain('href="javascript')
  })
})
