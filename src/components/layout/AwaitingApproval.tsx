import { Clock, XCircle } from 'lucide-react'
import { LogoMark } from '@/components/ui/Logo'
import { signOutAction } from '@/app-actions/auth'
import { switchOrganizationAction } from '@/app-actions/workspace'

/**
 * What the owner of a business that is not approved yet sees instead of the
 * dashboard. The database already refuses outlets, codes and products for it
 * and its codes are not live; this screen is the explanation, not the gate.
 */
export function AwaitingApproval({
  businessName,
  status,
  note,
  otherWorkspaces,
}: {
  businessName: string
  status: 'pending' | 'rejected'
  note: string | null
  otherWorkspaces: { id: string; name: string }[]
}) {
  const rejected = status === 'rejected'

  async function switchTo(form: FormData) {
    'use server'
    await switchOrganizationAction(form)
  }

  return (
    <div className="grid min-h-[100dvh] place-items-center bg-canvas px-6 text-center">
      <div className="max-w-md">
        <LogoMark size={44} className="mx-auto" />
        <span
          className={
            rejected
              ? 'mx-auto mt-5 grid size-12 place-items-center rounded-2xl bg-raised text-danger'
              : 'mx-auto mt-5 grid size-12 place-items-center rounded-2xl bg-accent-soft text-accent'
          }
        >
          {rejected ? <XCircle size={22} /> : <Clock size={22} />}
        </span>
        <h1 className="mt-4 font-display text-[22px] font-bold tracking-tight text-ink">
          {rejected ? `${businessName} was not approved` : `${businessName} is waiting for approval`}
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          {rejected
            ? 'Your registration was reviewed and not approved, so this business cannot collect reviews on ReviewDot.'
            : 'Thanks for registering. Our team checks every new business before it goes live. Once approved, you can add outlets, print QR codes and start collecting customer reviews. Come back to this page any time to check.'}
        </p>
        {note ? (
          <p className="mt-4 rounded-2xl border border-line bg-raised p-3 text-left text-[13px] text-ink-soft">
            <span className="font-medium text-ink">Note from ReviewDot: </span>
            {note}
          </p>
        ) : null}

        {otherWorkspaces.length ? (
          <div className="mt-6 space-y-2">
            <p className="text-[12px] text-faint">You also belong to</p>
            {otherWorkspaces.map((workspace) => (
              <form key={workspace.id} action={switchTo}>
                <input type="hidden" name="organizationId" value={workspace.id} />
                <button
                  type="submit"
                  className="w-full rounded-xl border border-line px-4 py-2.5 text-[13px] font-medium text-ink hover:bg-raised"
                >
                  Open {workspace.name}
                </button>
              </form>
            ))}
          </div>
        ) : null}

        <form action={signOutAction} className="mt-6">
          <button
            type="submit"
            className="rounded-xl border border-line px-4 py-2.5 text-[13px] font-medium text-ink hover:bg-raised"
          >
            Log out
          </button>
        </form>
      </div>
    </div>
  )
}
