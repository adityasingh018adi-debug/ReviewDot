import { serverClient } from './supabase.server'

/**
 * Business approval (0021), read through the signed-in user's own client so
 * row level security decides what comes back. The database is what enforces
 * approval — triggers refuse outlets, codes and products, and scans of an
 * unapproved business are not live. This module only lets the UI explain it.
 */

export type ApprovalStatus = 'pending' | 'approved' | 'rejected'

export type ActiveApproval = { status: ApprovalStatus; note: string | null }

const APPROVED: ActiveApproval = { status: 'approved', note: null }

function asStatus(value: unknown): ApprovalStatus {
  return value === 'pending' || value === 'rejected' ? value : 'approved'
}

/** The active business's status. Before 0021 is applied there is no gate to explain. */
export async function activeApproval(organizationId: string): Promise<ActiveApproval> {
  const supabase = await serverClient()
  const { data, error } = await supabase
    .from('organizations')
    .select('approval_status, approval_note')
    .eq('id', organizationId)
    .maybeSingle()
  if (error || !data) return APPROVED
  const row = data as { approval_status: unknown; approval_note: string | null }
  return { status: asStatus(row.approval_status), note: row.approval_note }
}

export type BusinessForReview = {
  id: string
  name: string
  category: string | null
  city: string | null
  createdAt: string
  status: ApprovalStatus
  note: string | null
  reviewedAt: string | null
  owners: { email: string | null; fullName: string | null }[]
  outlets: { name: string; city: string | null }[]
}

/**
 * Every business, newest first, for a platform admin. A non-admin calling this
 * gets back only their own organizations, because that is all RLS shows them —
 * the page checks the flag as well, but the policy is what holds.
 */
export async function businessesForReview(): Promise<BusinessForReview[] | null> {
  const supabase = await serverClient()
  const { data, error } = await supabase
    .from('organizations')
    .select(
      `id, name, category, city, created_at, approval_status, approval_note, reviewed_at,
       organization_members (role, profiles (email, full_name)),
       outlets (name, city)`,
    )
    .order('created_at', { ascending: false })
    .limit(500)

  if (error) return null

  type Row = {
    id: string
    name: string
    category: string | null
    city: string | null
    created_at: string
    approval_status: unknown
    approval_note: string | null
    reviewed_at: string | null
    organization_members:
      { role: string; profiles: { email: string | null; full_name: string | null } | null }[] | null
    outlets: { name: string; city: string | null }[] | null
  }

  return ((data ?? []) as unknown as Row[]).map((row) => ({
    id: row.id,
    name: row.name,
    category: row.category,
    city: row.city,
    createdAt: row.created_at,
    status: asStatus(row.approval_status),
    note: row.approval_note,
    reviewedAt: row.reviewed_at,
    owners: (row.organization_members ?? [])
      .filter((member) => member.role === 'OWNER')
      .map((member) => ({
        email: member.profiles?.email ?? null,
        fullName: member.profiles?.full_name ?? null,
      })),
    outlets: row.outlets ?? [],
  }))
}
