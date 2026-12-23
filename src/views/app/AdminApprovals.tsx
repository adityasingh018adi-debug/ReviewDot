'use client'

import { useState } from 'react'
import { Check, RotateCcw, X } from 'lucide-react'
import { Card, CardHeader } from '@/components/ui/Card'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Field'
import { reviewOrganizationAction } from '@/app-actions/approval'
import type { BusinessForReview } from '@/services/approval.server'

const TONE = { pending: 'warning', approved: 'positive', rejected: 'danger' } as const
const LABEL = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' } as const

export function AdminApprovals({ businesses }: { businesses: BusinessForReview[] | null }) {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending')

  if (!businesses) {
    return (
      <div className="space-y-6">
        <PageHeader title="Approvals" description="New businesses waiting to go live" />
        <Card>
          <p className="text-[14px] text-muted">
            Could not load businesses. If the database has not had update 0021 yet, run it in the Supabase SQL
            Editor first.
          </p>
        </Card>
      </div>
    )
  }

  const pending = businesses.filter((b) => b.status === 'pending')
  const shown = filter === 'pending' ? pending : businesses

  return (
    <div className="space-y-6">
      <PageHeader
        title="Approvals"
        description="Every new business waits here until you approve it. Until then it cannot add outlets or QR codes, and its codes do not collect reviews."
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={filter === 'pending' ? 'primary' : 'secondary'}
          onClick={() => setFilter('pending')}
        >
          Waiting ({pending.length})
        </Button>
        <Button
          size="sm"
          variant={filter === 'all' ? 'primary' : 'secondary'}
          onClick={() => setFilter('all')}
        >
          All businesses ({businesses.length})
        </Button>
      </div>

      {shown.length === 0 ? (
        <Card>
          <p className="text-[14px] text-muted">
            {filter === 'pending' ? 'Nothing waiting. New sign-ups will appear here.' : 'No businesses yet.'}
          </p>
        </Card>
      ) : (
        shown.map((business) => <BusinessCard key={business.id} business={business} />)
      )}
    </div>
  )
}

function BusinessCard({ business }: { business: BusinessForReview }) {
  const [note, setNote] = useState(business.note ?? '')
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function decide(decision: 'approved' | 'rejected' | 'pending') {
    const form = new FormData()
    form.set('organizationId', business.id)
    form.set('decision', decision)
    form.set('note', note)
    setPending(decision)
    setError(null)
    try {
      const result = await reviewOrganizationAction(form)
      if (result.error) setError(result.error)
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setPending(null)
    }
  }

  const where = [business.category, business.city].filter(Boolean).join(' · ')

  return (
    <Card>
      <CardHeader
        title={business.name}
        subtitle={`${where ? `${where} · ` : ''}registered ${new Date(business.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`}
        action={<Badge tone={TONE[business.status]}>{LABEL[business.status]}</Badge>}
      />
      <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
        <div>
          <dt className="text-faint">Owner</dt>
          <dd className="text-ink">
            {business.owners.length
              ? business.owners.map((o) => [o.fullName, o.email].filter(Boolean).join(' · ')).join(', ')
              : '—'}
          </dd>
        </div>
        <div>
          <dt className="text-faint">Outlets</dt>
          <dd className="text-ink">
            {business.outlets.length
              ? business.outlets.map((o) => [o.name, o.city].filter(Boolean).join(', ')).join(' · ')
              : '—'}
          </dd>
        </div>
      </dl>

      <label className="mt-4 block">
        <span className="mb-1.5 block text-[12px] text-muted">
          Note to the owner (optional, shown to them)
        </span>
        <Input
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. Please add your Google review link"
        />
      </label>

      {error ? (
        <p role="alert" className="mt-3 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        {business.status !== 'approved' ? (
          <Button size="sm" disabled={Boolean(pending)} onClick={() => decide('approved')}>
            <Check size={15} /> {pending === 'approved' ? 'Approving…' : 'Approve'}
          </Button>
        ) : null}
        {business.status !== 'rejected' ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={Boolean(pending)}
            onClick={() => decide('rejected')}
          >
            <X size={15} />{' '}
            {pending === 'rejected'
              ? 'Saving…'
              : business.status === 'approved'
                ? 'Revoke approval'
                : 'Reject'}
          </Button>
        ) : null}
        {business.status !== 'pending' ? (
          <Button size="sm" variant="ghost" disabled={Boolean(pending)} onClick={() => decide('pending')}>
            <RotateCcw size={15} /> Back to waiting
          </Button>
        ) : null}
      </div>
    </Card>
  )
}
