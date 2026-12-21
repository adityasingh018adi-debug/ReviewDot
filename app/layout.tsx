import type { Metadata, Viewport } from 'next'
import './globals.css'
import { ThemeScript } from '@/components/layout/ThemeScript'

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://reviewdot.in'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'ReviewDot — AI Customer Review & Feedback Platform',
    template: '%s · ReviewDot',
  },
  description:
    'Turn every customer experience into a review. ReviewDot collects feedback from a QR scan, drafts a review in the customer’s own words, and shows every outlet how it is performing.',
  keywords: [
    'customer feedback platform',
    'QR code reviews',
    'AI review writing',
    'Google review management',
    'multi-outlet analytics',
  ],
  // No site-wide canonical or og:url: inherited, they told crawlers and link
  // previews that every page without its own — /login, /signup, every /r/{code}
  // — was the homepage. Each indexable page declares its own canonical.
  openGraph: {
    type: 'website',
    siteName: 'ReviewDot',
    title: 'ReviewDot — Turn Every Customer Experience Into a Review',
    description:
      'AI-powered customer feedback and review management for businesses with one outlet or hundreds.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ReviewDot — Turn Every Customer Experience Into a Review',
    description:
      'AI-powered customer feedback and review management for businesses with one outlet or hundreds.',
  },
  // Listed explicitly because setting `icons` at all switches off Next's
  // file-based discovery of app/icon.png and app/apple-icon.png.
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icon.png', type: 'image/png', sizes: '512x512' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180' }],
  },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfbf9' },
    { media: '(prefers-color-scheme: dark)', color: '#080a09' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <ThemeScript />
      </head>
      <body>{children}</body>
    </html>
  )
}
