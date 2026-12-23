import type { ReactNode } from 'react'

/** Plain, server-rendered long-form text: legal pages must stay crawlable. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <article className="container-page max-w-3xl py-16">
      <h1 className="text-[32px] font-semibold leading-tight text-ink sm:text-[40px]">{title}</h1>
      <p className="mt-2 text-[13px] text-faint">Last updated {updated}</p>
      <div className="mt-10 space-y-5 text-[15px] leading-relaxed text-muted [&_a]:text-accent [&_a]:underline [&_h2]:mt-10 [&_h2]:text-[19px] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink [&_ul]:space-y-2">
        {children}
      </div>
    </article>
  )
}
