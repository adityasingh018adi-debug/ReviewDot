import { ImageResponse } from 'next/og'

/**
 * The preview a link to reviewdot.in shows on WhatsApp, LinkedIn, Slack and X.
 * Without one, a shared link is a bare line of text. Built at compile time, so it
 * costs nothing per request; every page that does not define its own inherits it.
 */
export const alt = 'ReviewDot — customers scan, rate, and AI writes the review in their own words'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const GREEN = '#0c6145'

export default function OpenGraphImage() {
  const square = (opacity: number) => (
    <div style={{ width: 56, height: 56, borderRadius: 16, background: '#fff', opacity }} />
  )
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px 80px',
          background: GREEN,
          color: '#fff',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', gap: 12 }}>
              {square(1)}
              {square(0.55)}
            </div>
            <div style={{ display: 'flex', gap: 12 }}>
              {square(0.55)}
              <div style={{ width: 56, height: 56, borderRadius: 28, background: '#fff' }} />
            </div>
          </div>
          <div style={{ fontSize: 56, fontWeight: 700, marginLeft: 12 }}>ReviewDot</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05 }}>Just tell us what you had.</div>
          <div style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, color: '#a7e3c8' }}>
            AI writes the review.
          </div>
          <div style={{ fontSize: 32, marginTop: 28, color: '#d6efe3' }}>
            Reviews for Google, Zomato and Swiggy · reviewdot.in
          </div>
        </div>
      </div>
    ),
    size,
  )
}
