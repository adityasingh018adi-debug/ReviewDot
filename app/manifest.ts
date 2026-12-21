import type { MetadataRoute } from 'next'

/** Lets an owner add the dashboard to their phone's home screen with the right name and icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'ReviewDot',
    short_name: 'ReviewDot',
    description: 'Customer feedback and AI-assisted reviews from a QR scan.',
    start_url: '/app',
    display: 'standalone',
    background_color: '#fbfbf9',
    theme_color: '#0c6145',
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  }
}
