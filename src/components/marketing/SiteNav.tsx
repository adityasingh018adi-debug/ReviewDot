'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, Moon, Sun, X } from 'lucide-react'
import { Logo } from '@/components/ui/Logo'
import { ButtonLink } from '@/components/ui/Button'
import { useTheme } from '@/lib/theme'
import { isDemo } from '@/lib/app-mode'
import { cn } from '@/lib/utils'

const LINKS = [
  { href: '/product', label: 'Product' },
  { href: '/solutions', label: 'Solutions' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/resources', label: 'Resources' },
]

export function SiteNav() {
  /*
   * Live deployments have accounts, so the header offers both ways in: "Log in"
   * for people who have one and "Start Free" for people who do not.
   *
   * Demo mode has neither, because it has no accounts at all — it offers the
   * dashboard directly. NEXT_PUBLIC_* is inlined at build time, so this is the
   * same answer here as it is on the server.
   */
  const demo = isDemo()
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const pathname = usePathname()
  const { theme, toggle } = useTheme()

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <header
      className={cn(
        'sticky top-0 z-50 transition-all duration-300',
        scrolled ? 'border-b border-line bg-canvas/85 backdrop-blur-xl' : 'border-b border-transparent',
      )}
    >
      <nav className="container-page flex h-16 items-center justify-between gap-6">
        <div className="flex items-center gap-8">
          <Logo />
          <div className="hidden items-center gap-1 md:flex">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  'rounded-xl px-3 py-2 text-[14px] font-medium transition-colors',
                  pathname === link.href ? 'text-ink' : 'text-muted hover:text-ink',
                )}
              >
                {link.label}
              </Link>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="hidden rounded-xl p-2.5 text-muted transition-colors hover:bg-raised hover:text-ink sm:block"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          {/*
            Hidden on a plain wrapper rather than on the buttons themselves.
            `hidden sm:inline-flex` on a ButtonLink fights the button's own
            `inline-flex`: same specificity, same utility group, so which one
            wins depends on stylesheet order rather than on intent — and it lost,
            leaving "Start Free" in the compact header and again inside the menu.
          */}
          <div className="hidden items-center gap-2 sm:flex">
            {demo ? (
              <ButtonLink href="/app" size="sm">
                Open dashboard
              </ButtonLink>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-xl px-3 py-2 text-[14px] font-medium text-ink transition-colors hover:bg-raised"
                >
                  Log in
                </Link>
                <ButtonLink href="/signup" size="sm">
                  Start Free
                </ButtonLink>
              </>
            )}
          </div>
          <button
            onClick={() => setOpen((value) => !value)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            className="rounded-xl p-2.5 text-ink transition-colors hover:bg-raised md:hidden"
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </nav>

      {open ? (
        <div className="border-t border-line bg-canvas md:hidden">
          <div className="container-page flex flex-col gap-1 py-4">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-[15px] font-medium text-ink-soft hover:bg-raised"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-2 flex gap-2">
              {demo ? (
                <ButtonLink href="/app" className="flex-1" onClick={() => setOpen(false)}>
                  Open dashboard
                </ButtonLink>
              ) : (
                <>
                  <ButtonLink
                    href="/login"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => setOpen(false)}
                  >
                    Log in
                  </ButtonLink>
                  <ButtonLink href="/signup" className="flex-1" onClick={() => setOpen(false)}>
                    Start Free
                  </ButtonLink>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </header>
  )
}
