import { createTransport } from 'nodemailer'
import { reportError } from '@/lib/observability'

/**
 * Outgoing email over SMTP (Hostinger's mailbox, or any other provider).
 *
 * Mail is a courtesy, never a gate: with SMTP unset nothing is sent and
 * nothing breaks, and a failed send is logged by scope and recipient count
 * only — never the address or the body.
 */

export type MailMessage = {
  to: string[]
  subject: string
  text: string
}

type SmtpConfig = {
  host: string
  port: number
  user: string
  pass: string
  from: string
}

export function smtpConfig(env: Record<string, string | undefined> = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim()
  const user = env.SMTP_USER?.trim()
  const pass = env.SMTP_PASS
  if (!host || !user || !pass) return null
  const port = Number(env.SMTP_PORT) || 465
  const from = env.MAIL_FROM?.trim() || `ReviewDot <${user}>`
  return { host, port, user, pass, from }
}

export function isMailConfigured(): boolean {
  return smtpConfig() !== null
}

/** Keeps only plausible, distinct addresses; a header can't be smuggled in. */
export function cleanRecipients(list: (string | null | undefined)[]): string[] {
  const seen = new Set<string>()
  for (const raw of list) {
    const address = (raw ?? '').trim().toLowerCase()
    if (!address || address.length > 254) continue
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(address)) continue
    seen.add(address)
  }
  return [...seen]
}

export async function sendMail(message: MailMessage): Promise<boolean> {
  if (typeof window !== 'undefined') throw new Error('sendMail must not run in a browser')
  const config = smtpConfig()
  const to = cleanRecipients(message.to)
  if (!config || to.length === 0) return false

  try {
    const transport = createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    })
    // One message per recipient, so owners of one business never see the
    // addresses of another person on the same alert.
    for (const recipient of to) {
      await transport.sendMail({
        from: config.from,
        to: recipient,
        subject: message.subject.replace(/[\r\n]+/g, ' ').slice(0, 200),
        text: message.text,
      })
    }
    return true
  } catch (error) {
    reportError('mail.send', error, { recipients: to.length })
    return false
  }
}
