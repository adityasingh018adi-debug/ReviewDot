import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage } from '@/views/marketing/legal/LegalPage'
import { contactEmail } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The terms for businesses using ReviewDot to collect customer feedback and reviews.',
  alternates: { canonical: '/terms' },
}

export default function Page() {
  const email = contactEmail()
  return (
    <LegalPage title="Terms of Service" updated="23 December 2026">
      <p>
        These terms apply to businesses that create an account on ReviewDot (<strong>reviewdot.in</strong>). By
        creating an account you agree to them. Customers who scan a code and leave feedback are covered by our{' '}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must give accurate details about yourself and the business, and be authorised to act for it.</li>
        <li>
          New businesses are checked before they go live. We may decline or suspend a business that appears false,
          misleading or in breach of these terms.
        </li>
        <li>You are responsible for the people you invite to your workspace and what they do there.</li>
      </ul>

      <h2>Honest reviews</h2>
      <p>ReviewDot exists to help real customers share real experiences. You agree not to:</p>
      <ul>
        <li>Write, buy or ask anyone to post fake reviews, or reviews about a business you do not run.</li>
        <li>Offer customers money, discounts or gifts in exchange for a positive review.</li>
        <li>
          Hide the public review option from unhappy customers. ReviewDot always offers it to every customer, and you
          must not work around that.
        </li>
        <li>
          Break the rules of the review sites you send customers to, including Google&apos;s policies on reviews.
        </li>
      </ul>
      <p>AI drafts are suggestions. The customer decides what to post, from their own account.</p>

      <h2>Plans and payment</h2>
      <p>
        Plan prices and limits are shown on the <Link href="/pricing">pricing page</Link>. Paid plans renew until
        cancelled, and you can cancel at any time; access continues to the end of the period already paid for. Prices
        include or exclude GST as stated at checkout.
      </p>

      <h2>Your data</h2>
      <p>
        You own the feedback your customers give you. We process it to provide the service, as described in the
        Privacy Policy. If you close your account, we delete your business data within 30 days, except where the law
        requires us to keep it.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not use ReviewDot to send spam, collect data you are not entitled to, attack the service, or for anything
        unlawful.
      </p>

      <h2>Availability and liability</h2>
      <p>
        We work to keep ReviewDot running but cannot promise it will never be interrupted. To the extent the law
        allows, our total liability to you is limited to the fees you paid us in the three months before the claim,
        and we are not liable for indirect losses such as lost profit or reputation.
      </p>

      <h2>Changes and governing law</h2>
      <p>
        We may update these terms; we will tell account holders by email before significant changes take effect.
        These terms are governed by the laws of India, and the courts of Mumbai, Maharashtra have jurisdiction.
      </p>

      <h2>Contact</h2>
      <p>
        Questions about these terms: <a href={`mailto:${email}`}>{email}</a>.
      </p>
    </LegalPage>
  )
}
