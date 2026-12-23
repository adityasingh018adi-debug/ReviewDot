import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage } from '@/views/marketing/legal/LegalPage'
import { contactEmail } from '@/lib/contact'

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What ReviewDot collects from businesses and their customers, why, who processes it, and your rights.',
  alternates: { canonical: '/privacy' },
}

export default function Page() {
  const email = contactEmail()
  return (
    <LegalPage title="Privacy Policy" updated="23 December 2026">
      <p>
        ReviewDot (<strong>reviewdot.in</strong>) helps businesses collect feedback and reviews from their customers
        through QR codes. This policy explains what we collect, why, and the choices you have. It is written to meet
        India&apos;s Digital Personal Data Protection Act, 2023.
      </p>

      <h2>If you scanned a ReviewDot QR code</h2>
      <p>We do not ask for your name, phone number or email. We store:</p>
      <ul>
        <li>The star rating, topics and comment you choose to submit, against the business you scanned.</li>
        <li>
          Any review text you write or generate, and whether you went on to a review site (such as Google). We never
          post anything on your behalf — you post it yourself, from your own account.
        </li>
        <li>
          A visit code made from your network address and browser, scrambled with a secret that changes every day. We
          use it to count unique visits and stop abuse; the address itself is never stored, and the code cannot follow
          you from one day to the next.
        </li>
      </ul>
      <p>
        The business you reviewed can read your rating and comment. If you ask our AI to draft a review, your rating,
        topics and comment are sent to our AI provider to write it; they are not used to train its models.
      </p>

      <h2>If you run a business on ReviewDot</h2>
      <ul>
        <li>Account details: your name, email address, and optionally your phone and photo.</li>
        <li>Business details: name, category, outlets, products, review-site links and team members you invite.</li>
        <li>How you use the dashboard, so we can keep it working and enforce plan limits.</li>
      </ul>
      <p>
        We use this to run your account, check new businesses before they go live, email you about approvals and
        low-rated feedback, and answer support requests. We do not sell personal data or use it for advertising.
      </p>

      <h2>Who processes data for us</h2>
      <ul>
        <li>Supabase — database and sign-in.</li>
        <li>Hostinger — website hosting and email.</li>
        <li>Anthropic — AI review drafts and the dashboard assistant.</li>
        <li>Google — only if you choose &ldquo;Sign in with Google&rdquo;.</li>
      </ul>
      <p>Some of these providers store data outside India. Each is bound by its own data-protection terms.</p>

      <h2>Cookies</h2>
      <p>
        We use only the cookies needed to keep you signed in and remember which workspace you are viewing. There are
        no advertising or tracking cookies.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Business accounts are kept while they are active. Customer feedback is kept for as long as the business that
        collected it keeps its account, then deleted with it. Server logs hold ids and counts only and are rotated
        regularly.
      </p>

      <h2>Your rights</h2>
      <p>
        You can ask to see, correct or delete your personal data, or withdraw consent, by writing to{' '}
        <a href={`mailto:${email}`}>{email}</a>. If you left feedback for a business, tell us which business and
        roughly when, since we hold no name to look you up by. We reply within 30 days. If you are not satisfied, you
        may complain to the Data Protection Board of India.
      </p>

      <h2>Changes</h2>
      <p>
        If we change this policy we will update the date above, and tell business account holders by email about
        anything significant. See also our <Link href="/terms">Terms of Service</Link>.
      </p>
    </LegalPage>
  )
}
