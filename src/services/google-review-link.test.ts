import { describe, expect, it } from 'vitest'
import { googleReviewLink } from './review-destination'

/** What an owner pastes as their Google review link, made into one that opens the review box. */
describe('googleReviewLink', () => {
  it('turns a bare Place ID into Google’s write-a-review link', () => {
    expect(googleReviewLink(' ChIJN1t_tDeuEmsRUsoyG83frY4 ')).toBe(
      'https://search.google.com/local/writereview?placeid=ChIJN1t_tDeuEmsRUsoyG83frY4',
    )
  })

  it('keeps the link Google Business Profile hands out', () => {
    expect(googleReviewLink('https://g.page/r/CabcDEF123/review')).toBe('https://g.page/r/CabcDEF123/review')
  })

  it('saves nothing for an empty value or something that is not a link', () => {
    expect(googleReviewLink('')).toBeNull()
    expect(googleReviewLink('my cafe on google')).toBeNull()
    expect(googleReviewLink('javascript:alert(1)')).toBeNull()
  })
})
