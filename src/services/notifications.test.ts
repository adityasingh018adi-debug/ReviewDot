import { describe, expect, it } from 'vitest'
import { cleanRecipients, smtpConfig } from './mail.server'
import { decisionMessage, lowRatingMessage, newBusinessMessage } from './notifications.server'

describe('smtpConfig', () => {
  it('is off until host, user and password are all set', () => {
    expect(smtpConfig({})).toBeNull()
    expect(smtpConfig({ SMTP_HOST: 'smtp.hostinger.com', SMTP_USER: 'a@b.in' })).toBeNull()
  })

  it('defaults to port 465 and a From built from the mailbox', () => {
    const config = smtpConfig({
      SMTP_HOST: 'smtp.hostinger.com',
      SMTP_USER: 'noreply@reviewdot.in',
      SMTP_PASS: 'x',
    })
    expect(config).toMatchObject({ port: 465, from: 'ReviewDot <noreply@reviewdot.in>' })
  })
})

describe('cleanRecipients', () => {
  it('drops blanks, duplicates and anything that could add a header', () => {
    expect(
      cleanRecipients(['A@x.in', 'a@x.in', '', null, 'bad', 'a@x.in\r\nBcc: z@z.in', 'b@y.com, c@z.com']),
    ).toEqual(['a@x.in'])
  })
})

describe('messages', () => {
  it('a new business links the admin to the approvals page', () => {
    const m = newBusinessMessage({ name: 'Chai Point', city: 'Mumbai', ownerEmail: 'o@x.in' })
    expect(m.subject).toContain('Chai Point')
    expect(m.text).toContain('/app/admin')
    expect(m.text).toContain('o@x.in')
  })

  it('only approve and reject send anything', () => {
    expect(decisionMessage({ name: 'X', decision: 'approved' })?.text).toContain('/app')
    expect(decisionMessage({ name: 'X', decision: 'rejected', note: 'Add your address' })?.text).toContain(
      'Add your address',
    )
    expect(decisionMessage({ name: 'X', decision: 'pending' })).toBeNull()
  })

  it('a low rating shows the stars, tags and comment', () => {
    const m = lowRatingMessage({
      organizationName: 'Love & Latte',
      outletName: 'Thane',
      rating: 2,
      tags: ['Slow service'],
      comment: 'Waited 30 minutes',
    })
    expect(m.subject).toBe('2★ feedback at Thane')
    expect(m.text).toContain('★★☆☆☆')
    expect(m.text).toContain('Slow service')
    expect(m.text).toContain('Waited 30 minutes')
  })
})
