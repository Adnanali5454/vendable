import { sendMail } from "@/lib/mailer"
import { formatMoney } from "@/lib/money"
import { siteUrl, storeName } from "@/lib/site"
import { escapeHtml } from "@/lib/utils"

export interface ReceiptData {
  orderNumber: string
  productName: string
  customerName: string | null
  amountCents: number
  discountCents: number
  currency: string
  downloadToken: string
  downloadLimit: number
  downloadExpiresAt: string | null
  delivery: "file" | "url" | "license"
  licenseKey: string | null
}

export function downloadUrl(token: string): string {
  return `${siteUrl()}/download/${encodeURIComponent(token)}`
}

const ACCENT = () => (/^#[0-9a-f]{6}$/i.test(process.env.NEXT_PUBLIC_ACCENT_COLOR || "") ? process.env.NEXT_PUBLIC_ACCENT_COLOR! : "#4f46e5")

function layout(title: string, body: string): string {
  const brand = escapeHtml(storeName())
  return `<!doctype html><html><body style="margin:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181b">
<table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 12px"><tr><td align="center">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:12px;border:1px solid #e4e4e7">
<tr><td style="padding:28px 32px 8px;font-size:13px;color:#71717a;letter-spacing:.04em;text-transform:uppercase">${brand}</td></tr>
<tr><td style="padding:0 32px 8px"><h1 style="margin:0;font-size:22px">${escapeHtml(title)}</h1></td></tr>
${body}
</table>
<p style="font-size:12px;color:#a1a1aa;margin:16px 0 0">Sent by ${brand} · <a href="${escapeHtml(siteUrl())}" style="color:#a1a1aa">${escapeHtml(siteUrl().replace(/^https?:\/\//, ""))}</a></p>
</td></tr></table></body></html>`
}

function button(href: string, label: string): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${ACCENT()};color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${escapeHtml(label)}</a>`
}

export function renderReceipt(d: ReceiptData): { subject: string; html: string; text: string } {
  const link = downloadUrl(d.downloadToken)
  const total = formatMoney(d.amountCents, d.currency)
  const expires = d.downloadExpiresAt ? new Date(d.downloadExpiresAt).toUTCString().replace(/ \d\d:\d\d:\d\d GMT$/, "") : null
  const greeting = d.customerName ? `Hi ${d.customerName}, thank you` : "Thank you"

  const rows = [
    ["Order", d.orderNumber],
    ["Product", d.productName],
    ...(d.discountCents > 0 ? [["Discount", `−${formatMoney(d.discountCents, d.currency)}`]] : []),
    ["Total", total],
  ]
  const table = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:6px 0;color:#71717a;font-size:14px">${escapeHtml(k)}</td><td style="padding:6px 0;text-align:right;font-size:14px;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join("")

  const license = d.licenseKey
    ? `<tr><td style="padding:8px 32px"><div style="background:#fafafa;border:1px dashed #d4d4d8;border-radius:8px;padding:16px">
<div style="font-size:13px;color:#71717a">Your license key</div>
<div style="font-family:ui-monospace,Menlo,monospace;font-size:18px;font-weight:700;letter-spacing:.05em;margin-top:6px">${escapeHtml(d.licenseKey)}</div></div></td></tr>`
    : ""

  const access =
    d.delivery === "license"
      ? ""
      : `<tr><td style="padding:16px 32px 8px">${button(link, d.delivery === "url" ? "Open your purchase" : "Download your file")}</td></tr>
<tr><td style="padding:0 32px 8px;font-size:12px;color:#71717a">${d.downloadLimit} downloads${expires ? `, available until ${escapeHtml(expires)}` : ""}. Keep this email: the button is your access link.</td></tr>`

  const html = layout(
    "Your order is ready",
    `<tr><td style="padding:4px 32px 12px;font-size:15px;line-height:1.5">${escapeHtml(greeting)} for your purchase.</td></tr>
<tr><td style="padding:0 32px"><table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #f4f4f5;border-bottom:1px solid #f4f4f5">${table}</table></td></tr>
${license}${access}<tr><td style="padding:8px 32px 28px"></td></tr>`,
  )

  const text = [
    `${greeting} for your purchase.`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ...(d.licenseKey ? ["", `License key: ${d.licenseKey}`] : []),
    ...(d.delivery === "license" ? [] : ["", `Access: ${link}`, `${d.downloadLimit} downloads${expires ? `, until ${expires}` : ""}.`]),
  ].join("\n")

  return { subject: `Your order ${d.orderNumber}: ${d.productName}`, html, text }
}

export async function sendReceipt(to: string, d: ReceiptData): Promise<void> {
  const r = renderReceipt(d)
  await sendMail({ to, subject: r.subject, html: r.html, text: r.text })
}

export function renderAccessReminder(orders: Array<{ order_number: string; product_name: string; download_token: string; delivery: string }>) {
  const items = orders
    .map(
      (o) =>
        `<tr><td style="padding:10px 32px;border-top:1px solid #f4f4f5"><div style="font-weight:600">${escapeHtml(o.product_name)}</div>
<div style="font-size:12px;color:#71717a;margin:2px 0 8px">Order ${escapeHtml(o.order_number)}</div>${button(downloadUrl(o.download_token), "Open")}</td></tr>`,
    )
    .join("")
  const html = layout("Your purchases", `<tr><td style="padding:4px 32px 12px;font-size:15px">Here are the access links for the orders on this email address.</td></tr>${items}<tr><td style="padding:12px"></td></tr>`)
  const text = ["Here are the access links for the orders on this email address.", "", ...orders.map((o) => `${o.product_name} (${o.order_number}): ${downloadUrl(o.download_token)}`)].join("\n")
  return { subject: `Your purchases from ${storeName()}`, html, text }
}

export async function sendSaleAlert(d: { orderNumber: string; productName: string; amountCents: number; currency: string; customerEmail: string }) {
  const to = process.env.STORE_OWNER_EMAIL
  if (!to) return
  const amount = formatMoney(d.amountCents, d.currency)
  await sendMail({
    to,
    subject: `New sale: ${d.productName} (${amount})`,
    html: layout("New sale", `<tr><td style="padding:4px 32px 28px;font-size:15px;line-height:1.6">${escapeHtml(d.customerEmail)} bought <b>${escapeHtml(d.productName)}</b> for ${escapeHtml(amount)}.<br/>Order ${escapeHtml(d.orderNumber)}.<br/><br/>${button(`${siteUrl()}/admin/orders`, "Open orders")}</td></tr>`),
    text: `${d.customerEmail} bought ${d.productName} for ${amount}. Order ${d.orderNumber}.`,
  })
}
