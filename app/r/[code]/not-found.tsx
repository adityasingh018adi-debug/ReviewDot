import Link from 'next/link'
import { LogoMark } from '@/components/ui/Logo'

/** An unknown or retired scan code. Served with a 404 status. */
export default function ScanCodeNotFound() {
  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas px-6">
      <div className="max-w-sm text-center">
        <LogoMark size={44} className="mx-auto" />
        <h1 className="mt-5 text-xl font-semibold tracking-tight text-ink">This code isn&apos;t active</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          This QR code doesn&apos;t exist or is no longer in use. Ask the team for an up-to-date one.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex h-11 items-center rounded-2xl border border-line bg-surface px-5 text-sm font-medium text-ink"
        >
          Go to ReviewDot
        </Link>
      </div>
    </div>
  )
}
