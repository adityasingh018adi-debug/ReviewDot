import { describe, expect, it } from 'vitest'
import { feedbackInvite, whatsappShareUrl } from './whatsapp'

describe('whatsappShareUrl', () => {
  it('encodes the whole message, link included', () => {
    const url = whatsappShareUrl(feedbackInvite('Love & Latte', 'https://reviewdot.in/r/abc123XYZ0'))
    expect(url.startsWith('https://wa.me/?text=')).toBe(true)
    const text = decodeURIComponent(url.slice('https://wa.me/?text='.length))
    expect(text).toContain('Love & Latte')
    expect(text).toContain('https://reviewdot.in/r/abc123XYZ0')
    // `&` must not split the query string
    expect(url).not.toContain('Love & Latte')
  })

  it('never asks for a positive review', () => {
    expect(feedbackInvite('X', 'u')).not.toMatch(/5|five|star|positive|good review/i)
  })
})
