import type { Destination, DestinationKind, ReviewDestinationService } from './types'

/**
 * Review destinations.
 *
 * The customer always sees every destination the business configured and picks
 * one; nothing here filters by sentiment. Posting itself happens on the external
 * platform, so the only thing recorded is the click-through.
 */

export const DESTINATION_LABELS: Record<DestinationKind, string> = {
  google: 'Google',
  zomato: 'Zomato',
  swiggy: 'Swiggy',
  instagram: 'Instagram',
  tripadvisor: 'Tripadvisor',
  facebook: 'Facebook',
  custom: 'Website',
}

/**
 * Instagram is a caption, not a review.
 *
 * Pasting four sentences of Google-style prose under a photo reads as a
 * different species of text. The customer is offered a short version instead,
 * generated from the same feedback.
 */
export function wantsCaption(kind: DestinationKind): boolean {
  return kind === 'instagram'
}

export type OutletDestinations = { outletId: string; destinations: Destination[] }

export class LocalReviewDestinationService implements ReviewDestinationService {
  private readonly clicks: { outletId: string; campaignId: string; kind: DestinationKind }[] = []

  constructor(private readonly configured: OutletDestinations[] = []) {}

  async listForOutlet(outletId: string): Promise<Destination[]> {
    return this.configured.find((entry) => entry.outletId === outletId)?.destinations ?? []
  }

  async recordClick(input: {
    outletId: string
    campaignId: string
    draftId?: string
    kind: DestinationKind
  }): Promise<void> {
    this.clicks.push({ outletId: input.outletId, campaignId: input.campaignId, kind: input.kind })
  }

  /** Test seam: what was recorded. */
  get recorded() {
    return [...this.clicks]
  }
}

/**
 * Turns what an owner pastes as their Google review link into one that opens
 * Google's "write a review" box directly.
 *
 * Google gives this link out in Business Profile ("Ask for reviews", a
 * g.page/r/…/review address), and that is kept as it is. A bare Place ID
 * (ChIJ…) becomes the documented writereview URL. Anything else must be an
 * http(s) URL, or nothing is saved. There is no way to post a review for a
 * customer: Google only accepts one from their own account, so the best a
 * link can do is open the box with the stars showing.
 */
export function googleReviewLink(raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  if (/^ChIJ[\w-]{10,}$/.test(value)) {
    return `https://search.google.com/local/writereview?placeid=${value}`
  }
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    return url.toString()
  } catch {
    return null
  }
}

/** Builds the destination list an outlet exposes, skipping anything unconfigured. */
export function destinationsFrom(outlet: {
  googleReviewUrl?: string | null
  reviewDestinations?: { kind: DestinationKind; url: string; label?: string }[] | null
}): Destination[] {
  const list: Destination[] = []
  if (outlet.googleReviewUrl) {
    list.push({ kind: 'google', label: DESTINATION_LABELS.google, url: outlet.googleReviewUrl })
  }
  for (const extra of outlet.reviewDestinations ?? []) {
    if (!extra.url) continue
    if (list.some((entry) => entry.kind === extra.kind)) continue
    list.push({ kind: extra.kind, label: extra.label ?? DESTINATION_LABELS[extra.kind], url: extra.url })
  }
  return list
}
