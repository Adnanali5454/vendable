import { afterEach, describe, expect, it, vi } from "vitest"
import { generateLicenseKey, licensePrefix, licenseState, normalizeInstance, normalizeLicenseKey, publicLicense, type LicenseRow } from "@/lib/licenses"

afterEach(() => vi.unstubAllEnvs())

const row = (over: Partial<LicenseRow> = {}): LicenseRow => ({
  id: "l1", order_id: "o1", product_id: "p1", product_name: "Plugin Pro", license_key: "VND-AAAA-BBBB-CCCC-DDDD",
  customer_email: "buyer@example.com", max_activations: 3, status: "active", expires_at: null, created_at: "2026-12-01T00:00:00Z",
  activations: 1, order_status: "completed", ...over,
})

describe("key format", () => {
  it("is PREFIX plus four groups of four from a no-lookalike alphabet", () => {
    for (let i = 0; i < 100; i++) expect(generateLicenseKey("VND")).toMatch(/^VND-([2-9A-HJKMNP-Z]{4}-){3}[2-9A-HJKMNP-Z]{4}$/)
  })
  it("reads the prefix from LICENSE_PREFIX, cleaned and capped at 8", () => {
    vi.stubEnv("LICENSE_PREFIX", "my-app!")
    expect(licensePrefix()).toBe("MYAPP")
    vi.stubEnv("LICENSE_PREFIX", "abcdefghijk")
    expect(licensePrefix()).toBe("ABCDEFGH")
    vi.stubEnv("LICENSE_PREFIX", "--")
    expect(licensePrefix()).toBe("VND")
  })
  it("normalises pasted keys", () => {
    expect(normalizeLicenseKey("  vnd-aaaa-bbbb -cccc-dddd \n")).toBe("VND-AAAA-BBBB-CCCC-DDDD")
  })
  it("accepts instances of 1 to 200 characters only", () => {
    expect(normalizeInstance(" host-1 ")).toBe("host-1")
    expect(normalizeInstance("")).toBeNull()
    expect(normalizeInstance("   ")).toBeNull()
    expect(normalizeInstance("x".repeat(201))).toBeNull()
    expect(normalizeInstance(42)).toBeNull()
  })
})

describe("licenseState", () => {
  const now = new Date("2027-01-01T00:00:00Z")
  it("is valid for an active key on a paid order", () => {
    expect(licenseState(row(), now)).toMatchObject({ valid: true })
    expect(licenseState(row({ expires_at: "2027-06-01T00:00:00Z" }), now)).toMatchObject({ valid: true })
  })
  it("explains each way a key stops working, refund first", () => {
    expect(licenseState(null, now)).toMatchObject({ valid: false, code: "not_found" })
    expect(licenseState(row({ status: "revoked" }), now)).toMatchObject({ valid: false, code: "revoked" })
    expect(licenseState(row({ expires_at: "2026-12-31T23:59:59Z" }), now)).toMatchObject({ valid: false, code: "expired" })
    expect(licenseState(row({ order_status: "refunded", status: "revoked" }), now)).toMatchObject({ valid: false, code: "refunded" })
  })
})

describe("publicLicense", () => {
  it("never exposes the buyer's email or internal ids", () => {
    const out = publicLicense(row())
    expect(JSON.stringify(out)).not.toContain("buyer@example.com")
    expect(out).toEqual({ product: "Plugin Pro", status: "active", expires_at: null, activations: 1, max_activations: 3 })
  })
})
