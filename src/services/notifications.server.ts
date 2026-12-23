import { serviceClient } from '@/services/supabase.server'
import { sendMail, isMailConfigured } from '@/services/mail.server'
import { checkLimit } from '@/services/rate-limit.server'
import { absoluteUrl } from '@/lib/site-url'
import { reportError } from '@/lib/observability'

/**
 * The three emails ReviewDot sends on its own: a new business to approve, the
 * decision to its owner, and a 1–3★ visit to the business while the customer
 * may still be there to put it right.
 *
 * Each runs after the response (`after()` in the caller), reads recipients
 * with the service client because there is no signed-in reader on the scan
 * path, and gives up quietly — a missing mailbox never fails a sign-up, a
 * decision or a customer.
 */

/* --------------------------------------------------------- message text */

export function newBusinessMessage(input: { name: string; city?: string | null; ownerEmail?: string | null }) {
  const where = input.city ? ` in ${input.city}` : ''
  return {
    subject: `New business waiting for approval: ${input.name}`,
    text: [
      `${input.name}${where} has registered on ReviewDot and is waiting for your approval.`,
      input.ownerEmail ? `Owner: ${input.ownerEmail}` : '',
      '',
      `Review it here: ${absoluteUrl('/app/admin')}`,
    ]
      .filter((line, i, all) => line !== '' || all[i - 1] !== '')
      .join('\n'),
  }
}

export function decisionMessage(input: { name: string; decision: string; note?: string | null }) {
  const note = input.note ? `\n\nNote from ReviewDot: ${input.note}` : ''
  if (input.decision === 'approved') {
    return {
      subject: `${input.name} is approved on ReviewDot`,
      text:
        `Good news — ${input.name} is approved. You can now add outlets, print QR codes and start collecting customer reviews.` +
        note +
        `\n\nOpen your dashboard: ${absoluteUrl('/app')}`,
    }
  }
  if (input.decision === 'rejected') {
    return {
      subject: `${input.name} was not approved on ReviewDot`,
      text:
        `We could not approve ${input.name} on ReviewDot yet.` +
        note +
        `\n\nReply to this email if you think this is a mistake.`,
    }
  }
  return null
}

export function lowRatingMessage(input: {
  organizationName: string
  outletName: string
  rating: number
  tags: string[]
  comment: string
}) {
  const stars = '★'.repeat(input.rating) + '☆'.repeat(5 - input.rating)
  const comment = input.comment.trim().slice(0, 600)
  return {
    subject: `${input.rating}★ feedback at ${input.outletName}`,
    text: [
      `A customer at ${input.outletName} (${input.organizationName}) just left ${stars}.`,
      input.tags.length ? `They mentioned: ${input.tags.slice(0, 8).join(', ')}` : '',
      comment ? `\n“${comment}”` : '',
      '',
      `They may still be there. See it and reply: ${absoluteUrl('/app/feedback')}`,
    ]
      .filter(Boolean)
      .join('\n'),
  }
}

/* ------------------------------------------------------------ recipients */

type MemberRow = { role: string; profiles: { email: string | null } | { email: string | null }[] | null }

async function memberEmails(organizationId: string, roles: string[]): Promise<string[]> {
  const { data, error } = await serviceClient()
    .from('organization_members')
    .select('role, profiles (email)')
    .eq('organization_id', organizationId)
    .in('role', roles)
  if (error || !data) return []
  return (data as MemberRow[]).flatMap((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
    return profile?.email ? [profile.email] : []
  })
}

async function platformAdminEmails(): Promise<string[]> {
  const extra = (process.env.ADMIN_NOTIFY_EMAIL ?? '').split(',')
  const { data } = await serviceClient().from('profiles').select('email').eq('is_platform_admin', true)
  return [...extra, ...((data ?? []) as { email: string | null }[]).map((row) => row.email ?? '')]
}

async function guarded(label: string, meta: Record<string, string>, run: () => Promise<void>) {
  if (!isMailConfigured()) return
  try {
    await run()
  } catch (error) {
    reportError('notify', error, { kind: label, ...meta })
  }
}

/* ---------------------------------------------------------------- events */

export async function notifyNewBusiness(organizationId: string): Promise<void> {
  await guarded('new-business', { organizationId }, async () => {
    const { data } = await serviceClient()
      .from('organizations')
      .select('name, city, approval_status')
      .eq('id', organizationId)
      .maybeSingle()
    // Already approved (an admin signing up, or a database before 0021):
    // there is nothing to review.
    if (!data || (data as { approval_status?: string }).approval_status !== 'pending') return
    const [owner] = await memberEmails(organizationId, ['OWNER'])
    const org = data as { name: string; city: string | null }
    await sendMail({ to: await platformAdminEmails(), ...newBusinessMessage({ ...org, ownerEmail: owner }) })
  })
}

export async function notifyDecision(organizationId: string, decision: string, note: string | null): Promise<void> {
  await guarded('decision', { organizationId }, async () => {
    const { data } = await serviceClient().from('organizations').select('name').eq('id', organizationId).maybeSingle()
    if (!data) return
    const message = decisionMessage({ name: (data as { name: string }).name, decision, note })
    if (!message) return
    await sendMail({ to: await memberEmails(organizationId, ['OWNER', 'ADMIN']), ...message })
  })
}

export async function notifyLowRating(input: {
  organizationId: string
  organizationName: string
  outletName: string
  rating: number
  tags: string[]
  comment: string
}): Promise<void> {
  if (input.rating > 3) return
  await guarded('low-rating', { organizationId: input.organizationId }, async () => {
    // A bad afternoon should not become forty emails.
    const verdict = await checkLimit(`alert:${input.organizationId}`, 20, 3600)
    if (!verdict.ok) return
    await sendMail({
      to: await memberEmails(input.organizationId, ['OWNER', 'ADMIN']),
      ...lowRatingMessage(input),
    })
  })
}
