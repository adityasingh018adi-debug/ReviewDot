'use server'

import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { notifyDecision } from '@/services/notifications.server'
import { serverClient } from '@/services/supabase.server'
import { getWorkspaceSession } from '@/services/auth.server'
import { isSupabaseConfigured } from '@/services/supabase'
import { reportError } from '@/lib/observability'

export type ApprovalResult = { error?: string; ok?: true }

const DECISIONS = ['approved', 'rejected', 'pending'] as const

/**
 * A platform admin's decision on a business. The flag is checked here so a
 * non-admin gets a plain answer, but app_review_organization() checks it again
 * in the database, and that check is the one that holds.
 */
export async function reviewOrganizationAction(form: FormData): Promise<ApprovalResult> {
  if (!isSupabaseConfigured()) return { error: 'This deployment has no database configured.' }
  const session = await getWorkspaceSession()
  if (!session?.user.isPlatformAdmin) return { error: 'Only a platform admin can approve businesses.' }

  const organizationId = String(form.get('organizationId') ?? '').trim()
  const decision = String(form.get('decision') ?? '').trim()
  const note = String(form.get('note') ?? '')
    .trim()
    .slice(0, 500)
  if (!organizationId) return { error: 'Missing business.' }
  if (!(DECISIONS as readonly string[]).includes(decision)) return { error: 'Unknown decision.' }

  const supabase = await serverClient()
  const { error } = await supabase.rpc('app_review_organization', {
    org: organizationId,
    decision,
    note: note || null,
  })

  if (error) {
    reportError('org.approval', error.message, { code: error.code })
    return {
      error:
        error.code === 'PGRST202' || error.code === '42883'
          ? 'The database needs update 0021 before businesses can be approved.'
          : 'Could not save that decision.',
    }
  }

  after(() => notifyDecision(organizationId, decision, note || null))
  revalidatePath('/app/admin')
  return { ok: true }
}
