import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage } from '@/views/marketing/legal/LegalPage'
import { contactEmail, contactWhatsApp } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Get help with ReviewDot, ask about plans, or make a privacy request.',
  alternates: { canonical: '/contact' },
}

export default function Page() {
  const email = contactEmail()
  const whatsapp = contactWhatsApp()
  return (
    <LegalPage title="Contact us" updated="23 December 2026">
      <p>We usually reply within one working day.</p>
      <h2>Email</h2>
      <p>
        <a href={`mailto:${email}`}>{email}</a> — support, plans, partnerships and privacy requests.
      </p>
      {whatsapp ? (
        <>
          <h2>WhatsApp</h2>
          <p>
            <a href={`https://wa.me/${whatsapp}`} rel="noopener noreferrer">
              Message us on WhatsApp
            </a>
          </p>
        </>
      ) : null}
      <h2>Your business is waiting for approval?</h2>
      <p>
        We check every new business, usually within a day. If it has been longer, email us from the address you signed
        up with and include your business name.
      </p>
      <h2>Left feedback for a business?</h2>
      <p>
        To have it removed, email us with the business name and roughly when you left it. See our{' '}
        <Link href="/privacy">Privacy Policy</Link> for your rights.
      </p>
    </LegalPage>
  )
}
