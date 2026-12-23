/**
 * The public address for support and privacy requests. Set
 * NEXT_PUBLIC_CONTACT_EMAIL to a mailbox that is actually read; the default is
 * an address on our own domain, never a person's private one.
 */
export function contactEmail(): string {
  return process.env.NEXT_PUBLIC_CONTACT_EMAIL?.trim() || 'support@reviewdot.in'
}

/** Optional WhatsApp number for support, digits only with country code. */
export function contactWhatsApp(): string | null {
  const digits = (process.env.NEXT_PUBLIC_CONTACT_WHATSAPP ?? '').replace(/\D/g, '')
  return digits.length >= 10 ? digits : null
}
