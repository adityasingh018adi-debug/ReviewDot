import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getWorkspaceSession } from '@/services/auth.server'
import { businessesForReview } from '@/services/approval.server'
import { appMode } from '@/lib/app-mode'
import { AdminApprovals } from '@/views/app/AdminApprovals'

export const metadata: Metadata = { title: 'Approvals' }
export const dynamic = 'force-dynamic'

/**
 * ReviewDot's own approval queue. Not part of any business's dashboard: a
 * non-admin gets a 404 rather than a page that hints it exists.
 */
export default async function Page() {
  if (appMode() !== 'live') notFound()
  const session = await getWorkspaceSession()
  if (!session?.user.isPlatformAdmin) notFound()

  const businesses = await businessesForReview()
  return <AdminApprovals businesses={businesses} />
}
