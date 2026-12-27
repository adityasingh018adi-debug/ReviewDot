import { describe, expect, it } from 'vitest'
import { DEFAULT_WRITER } from '@/lib/review-writer'
import { toPublicScanContext, type ScanContext } from './scan-context'

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i

const context: ScanContext = {
  campaignId: '4f9c1d2e-0000-4000-8000-000000000001',
  publicId: 'k7m2p9qrst',
  referenceCode: 'RD-LL-TH-T04',
  organizationId: '4f9c1d2e-0000-4000-8000-000000000002',
  organizationName: 'Love & Latte',
  outletId: '4f9c1d2e-0000-4000-8000-000000000003',
  outletName: 'Thane',
  placement: 'Table 04',
  campaignType: 'table',
  productId: '4f9c1d2e-0000-4000-8000-000000000004',
  productName: 'Mango Cheesecake',
  destinations: [{ kind: 'google', label: 'Google', url: 'https://g.page/r/example/review' }],
  writer: DEFAULT_WRITER,
}

describe('toPublicScanContext', () => {
  it('sends the browser names and links, never an internal id', () => {
    const shipped = JSON.stringify(toPublicScanContext(context))
    expect(shipped).not.toMatch(UUID)
    expect(shipped).not.toMatch(/campaignId|organizationId|outletId|productId|publicId/)
    expect(shipped).toContain('Love & Latte')
    expect(shipped).toContain('https://g.page/r/example/review')
  })

  it('drops anything extra a destination object might carry', () => {
    const withExtra = {
      ...context,
      destinations: [{ kind: 'google', label: 'Google', url: 'https://x.test', outletId: context.outletId }],
    } as unknown as ScanContext
    expect(JSON.stringify(toPublicScanContext(withExtra))).not.toMatch(UUID)
  })
})
