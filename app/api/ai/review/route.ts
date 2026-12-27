import { NextResponse } from 'next/server'
import { clientIp } from '@/lib/rate-limit'
import { checkLimit, retryAfterSeconds } from '@/services/rate-limit.server'
import { LocalAIReviewService, groundingIssues } from '@/services/ai-review'
import { ClaudeReviewService } from '@/services/ai-review.server'
import { firstIssue, reviewDraftSchema } from '@/lib/schemas'
import { authorizeJourneyDraft } from '@/services/review-journey.server'
import { checkQuotaForCampaign } from '@/services/quota.server'
import { reportError } from '@/lib/observability'

/**
 * Drafts a review from a customer's own feedback.
 *
 * Server-side on purpose: the Anthropic key stays in the server environment and
 * never reaches the browser. Without a key the deterministic local adapter
 * answers instead, so the flow always works.
 *
 * Public, because a customer scanning a code has no account — but not open.
 * Two kinds of caller, each with its own bound:
 *
 *   A customer: names the code and the scan session it opened. The campaign,
 *   session and rating are checked (review-journey.server), the names in the
 *   prompt come from the campaign, and the business's monthly AI allowance is
 *   checked. Each session gets a handful of drafts — enough to try moods.
 *
 *   The /product demo: no code. A visitor gets a few an hour, and the whole
 *   site a fixed number a day, so the demo cannot become a free model proxy.
 *
 * Whatever goes wrong, the customer still has their own words: the client
 * falls back to them on any error.
 */

export const runtime = 'nodejs'

/** Keyed on the address. Generous: a whole café shares one. */
const IP_LIMIT = { max: 12, windowSeconds: 60 }
/** Moods, lengths, languages and a caption, for one visit. */
const SESSION_LIMIT = { max: 10, windowSeconds: 60 * 60 }
/** A busy outlet's whole hour; above this, sessions are being minted, not scanned. */
const CAMPAIGN_LIMIT = { max: 200, windowSeconds: 60 * 60 }
const DEMO_IP_LIMIT = { max: 6, windowSeconds: 60 * 60 }
const DEMO_SITE_LIMIT = { max: 300, windowSeconds: 24 * 60 * 60 }

function tooMany(verdict: Awaited<ReturnType<typeof checkLimit>>) {
  return NextResponse.json(
    { error: 'Too many requests, please retry shortly.' },
    { status: 429, headers: { 'retry-after': String(retryAfterSeconds(verdict)) } },
  )
}

export async function POST(request: Request) {
  const ip = clientIp(request.headers)
  const perIp = await checkLimit(`ai-review:${ip}`, IP_LIMIT.max, IP_LIMIT.windowSeconds)
  if (!perIp.ok) return tooMany(perIp)

  const parsed = reviewDraftSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 })
  }
  const input = { ...parsed.data }

  if (input.publicId) {
    const journey = await authorizeJourneyDraft({
      publicId: input.publicId,
      sessionId: input.sessionId,
      rating: input.rating,
    })
    if (!journey.ok) return NextResponse.json({ error: journey.reason }, { status: journey.status })

    const { context } = journey
    const perSession = await checkLimit(
      `ai-review:session:${input.sessionId ?? context.campaignId}`,
      SESSION_LIMIT.max,
      SESSION_LIMIT.windowSeconds,
    )
    if (!perSession.ok) return tooMany(perSession)
    const perCampaign = await checkLimit(
      `ai-review:campaign:${context.campaignId}`,
      CAMPAIGN_LIMIT.max,
      CAMPAIGN_LIMIT.windowSeconds,
    )
    if (!perCampaign.ok) return tooMany(perCampaign)

    const quota = await checkQuotaForCampaign(context.organizationId, 'ai_drafts_per_month')
    if (!quota.allowed) {
      reportError('draft.save', 'AI draft quota reached', {
        organizationId: context.organizationId,
        used: quota.used,
        limit: quota.limit,
      })
      // The customer keeps their own words; the business sees why in its plan.
      return NextResponse.json({ error: 'Drafting is unavailable right now.' }, { status: 403 })
    }

    // The prompt names what the campaign says, not what the request claimed.
    input.businessName = context.organizationName
    input.outletName = context.outletName ?? ''
    input.productName = context.productName ?? undefined
  } else {
    const perVisitor = await checkLimit(`ai-review:demo:${ip}`, DEMO_IP_LIMIT.max, DEMO_IP_LIMIT.windowSeconds)
    if (!perVisitor.ok) return tooMany(perVisitor)
    const site = await checkLimit('ai-review:demo:site', DEMO_SITE_LIMIT.max, DEMO_SITE_LIMIT.windowSeconds)
    if (!site.ok) return tooMany(site)
  }

  const apiKey = process.env.ANTHROPIC_API_KEY
  const service = apiKey ? new ClaudeReviewService(apiKey) : new LocalAIReviewService()
  const draft = await service.draftReview(input)

  // belt and braces: never return a draft that adds claims the customer did not make
  if (groundingIssues(input.comment, draft.text).length) {
    const safe = await new LocalAIReviewService().draftReview(input)
    return NextResponse.json({ ...safe, fellBack: true })
  }

  return NextResponse.json(draft)
}
