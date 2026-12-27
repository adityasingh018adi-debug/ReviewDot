'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { cookies } from 'next/headers'
import { serverClient } from '@/services/supabase.server'
import { ACTIVE_ORG_COOKIE, SupabaseAuthService } from '@/services/auth.server'
import { isSupabaseConfigured } from '@/services/supabase'
import { absoluteUrl, safeNextPath } from '@/lib/site-url'
import { authLimit } from '@/services/auth-limits.server'

/**
 * Authentication, as server actions.
 *
 * Every one of these returns a message rather than throwing, so the form can
 * show it, except where the outcome is a redirect. Messages are deliberately
 * vague about whether an account exists: "check your email" and "those details
 * did not match" leak nothing to someone probing for registered addresses.
 */

export type AuthResult = {
  error?: string
  notice?: string
  /** Email-code sign-in: a code is on its way, so the form moves to the code step. */
  sent?: boolean
}

const NOT_CONFIGURED: AuthResult = {
  error: 'Accounts are not available on this deployment yet.',
}

function field(form: FormData, name: string): string {
  const value = form.get(name)
  return typeof value === 'string' ? value.trim() : ''
}

function validate(email: string, password: string): string | null {
  if (!email || !email.includes('@')) return 'Enter a valid email address.'
  if (password.length < 8) return 'Use a password of at least 8 characters.'
  return null
}

export async function signUpAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const email = field(form, 'email').toLowerCase()
  const password = field(form, 'password')
  const fullName = field(form, 'fullName')

  const invalid = validate(email, password)
  if (invalid) return { error: invalid }

  const limited = await authLimit('sign-up', email)
  if (limited) return { error: limited }

  // Where to land afterwards. Onboarding for someone starting a business of
  // their own; the invitation they came from, if they came from one. Anything
  // that would leave the site is refused by safeNextPath.
  const next = safeNextPath(field(form, 'next'), '/onboarding')

  const supabase = await serverClient()
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: fullName ? { full_name: fullName } : undefined,
      emailRedirectTo: absoluteUrl(`/auth/callback?next=${encodeURIComponent(next)}`),
    },
  })

  if (error) return signUpFailure(error)

  // A confirmed session means email confirmation is off; otherwise they have
  // mail waiting. The profile row is created by the database trigger either way.
  if (data.session) redirect(next)

  return { notice: 'Check your email for a link to confirm your address.' }
}

export async function signInAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const email = field(form, 'email').toLowerCase()
  const password = field(form, 'password')
  if (!email || !password) return { error: 'Enter your email and password.' }

  const limited = await authLimit('password', email)
  if (limited) return { error: limited }

  const supabase = await serverClient()
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) return signInFailure(supabase, email, error)

  // Credentials accepted is not the same as signed in. The session is what the
  // cookie is written from, so redirecting to the dashboard without one lands
  // the user on a page that will bounce them straight back here, looking for
  // all the world like the password was wrong.
  if (!data.session) return { error: 'Could not start a session. Please try again.' }

  revalidatePath('/', 'layout')
  redirect(await destinationAfterSignIn(data.session.user.id, field(form, 'next')))
}

type AuthFailure = { code?: string; status?: number; name?: string; message?: string }

/**
 * What a failed sign-up tells the person.
 *
 * It used to pass Supabase's raw text through, so the first thing a new
 * customer saw on a fresh project was "email rate limit exceeded". Supabase's
 * built-in mailer allows only a few confirmation emails an hour per project, and
 * a live test on reviewdot.in hit that after one sign-up. That one is a problem
 * on our side, not theirs, and should read like it. Validation messages (a bad
 * address, a weak password) are still Supabase's own, because they're accurate
 * and about what the person typed.
 */
function signUpFailure(error: AuthFailure): AuthResult {
  console.log(
    JSON.stringify({ level: 'info', scope: 'auth.sign_up_failed', code: error.code ?? null, status: error.status ?? null }),
  )
  if (error.code === 'over_email_send_rate_limit') {
    return {
      error:
        'We could not send your confirmation email just now — too many have gone out recently. Please try again in an hour.',
    }
  }
  if (error.code === 'over_request_rate_limit' || error.status === 429) {
    return { error: 'Too many attempts. Please wait a few minutes and try again.' }
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || (error.status ?? 0) >= 500) {
    return { error: 'We could not reach the sign-up service. Please try again in a moment.' }
  }
  return { error: error.message || 'Could not create the account. Please try again.' }
}

/**
 * What a failed sign-in tells the person.
 *
 * A wrong password and an unknown address share one message, so the form can't
 * be used to find out who has an account. Everything else used to share it as
 * well, and that hid the commonest live failure: someone signs up, doesn't click
 * the confirmation link, and is told their password is wrong on every attempt.
 * Supabase only reports `email_not_confirmed` once the password has matched, so
 * saying so reveals nothing to someone who doesn't already know the password.
 * In that case the confirmation link is sent again too, because it was probably
 * lost to a spam folder or the default mailer's hourly limit.
 *
 * Logged by code and status only, never the address.
 */
async function signInFailure(
  supabase: Awaited<ReturnType<typeof serverClient>>,
  email: string,
  error: AuthFailure,
): Promise<AuthResult> {
  console.log(
    JSON.stringify({ level: 'info', scope: 'auth.sign_in_failed', code: error.code ?? null, status: error.status ?? null }),
  )

  if (error.code === 'email_not_confirmed') {
    try {
      await supabase.auth.resend({
        type: 'signup',
        email,
        options: { emailRedirectTo: absoluteUrl('/auth/callback?next=%2Fapp') },
      })
    } catch {
      // a failed resend changes nothing about what to tell them
    }
    return {
      error:
        'Confirm your email address first. We have sent you a new confirmation link — check your inbox and spam folder.',
    }
  }

  if (
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit' ||
    error.status === 429
  ) {
    return { error: 'Too many attempts. Please wait a few minutes and try again.' }
  }

  // The library marks a request that never got an answer as a retryable fetch
  // error with status 0; 5xx means the auth server failed. Neither says anything
  // about the password.
  if (error.name === 'AuthRetryableFetchError' || error.status === 0 || (error.status ?? 0) >= 500) {
    return { error: 'We could not reach the sign-in service. Please try again in a moment.' }
  }

  return { error: 'Those details did not match an account.' }
}

/**
 * Where a sign-in lands.
 *
 * A session is not a destination. Someone signing in for the first time after
 * confirming their address has no organization yet, and sending them to the
 * dashboard so it can bounce them to onboarding is a hop this function already
 * knows the answer to.
 *
 * An explicit `next` always wins, and that is not a nicety: a person following
 * an invitation has no workspace of their own, so deciding from membership
 * alone would send them to onboarding to create a second business instead of
 * joining the one that invited them.
 *
 * Membership is read rather than `getUser()` re-asked, because the credentials
 * were just checked — revalidating the token one line after minting it is a
 * round trip that answers a question nobody asked.
 */
async function destinationAfterSignIn(userId: string, requested: string): Promise<string> {
  const explicit = safeNextPath(requested, '')
  if (explicit) return explicit

  // A membership read that fails says nothing about whether this person has a
  // workspace, so it must not answer the question. `/app` is the safe default:
  // its layout resolves the same membership again and sends a brand-new user on
  // to onboarding, or offers a retry if the database is still unreachable.
  // Guessing `/onboarding` here would ask an established owner to create a
  // second business.
  const memberships = await new SupabaseAuthService().getMemberships(userId).catch(() => null)
  if (!memberships) return '/app'

  return memberships.length ? '/app' : '/onboarding'
}

/* ------------------------------------------------------------ email code */

/**
 * Sign in, or sign up, with a one-time code sent by email.
 *
 * One flow for both: Supabase creates the account if the address is new, and
 * entering the code proves the person owns the address. That stands in for the
 * separate confirmation email, which was where sign-ups got stuck.
 * `app_accept_invite()` trusts profiles.email, so proof of ownership is what
 * keeps a team invitation for one address from being accepted by someone who
 * merely typed it.
 *
 * The answer is the same whether or not the address already had an account, so
 * the form can't be used to find out who is registered.
 *
 * The email template has to contain {{ .Token }} for a code to appear in it.
 * Supabase's defaults send only a link, which also works: it lands on
 * /auth/callback, the same place a Google sign-in does.
 */
export async function requestEmailCodeAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const email = field(form, 'email').toLowerCase()
  if (!email || !email.includes('@')) return { error: 'Enter a valid email address.' }
  const fullName = field(form, 'fullName')
  const next = safeNextPath(field(form, 'next'), '')

  const limited = await authLimit('code-request', email)
  if (limited) return { error: limited }

  const supabase = await serverClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      data: fullName ? { full_name: fullName } : undefined,
      emailRedirectTo: absoluteUrl(`/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ''}`),
    },
  })

  if (error) {
    console.log(
      JSON.stringify({ level: 'info', scope: 'auth.code_request_failed', code: error.code ?? null, status: error.status ?? null }),
    )
    if (error.code === 'over_email_send_rate_limit') {
      return {
        error:
          'We could not send a code just now — too many emails have gone out recently. Please try again later.',
      }
    }
    if (error.code === 'over_request_rate_limit' || error.status === 429) {
      return { error: 'Please wait a minute before asking for another code.' }
    }
    if (error.code === 'email_address_invalid' || error.code === 'validation_failed') {
      return { error: 'Enter a valid email address.' }
    }
    if (error.code === 'signup_disabled' || error.code === 'otp_disabled' || error.code === 'email_provider_disabled') {
      return { error: 'Signing in by email code is not switched on yet. Use Google or a password for now.' }
    }
    return { error: 'We could not send a code just now. Please try again in a moment.' }
  }

  return { sent: true, notice: `We sent a sign-in code to ${email}. It may take a minute to arrive.` }
}

/** Checks the code from the email and starts the session. */
export async function verifyEmailCodeAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const email = field(form, 'email').toLowerCase()
  // People paste codes with spaces or dashes in them; only the digits count.
  const token = field(form, 'token').replace(/\D/g, '')
  if (!email) return { error: 'Enter your email address first.' }
  if (token.length < 6 || token.length > 10) return { error: 'Enter the code from the email.' }

  const limited = await authLimit('code-verify', email)
  if (limited) return { error: limited }

  const supabase = await serverClient()
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' })

  if (error) {
    console.log(
      JSON.stringify({ level: 'info', scope: 'auth.code_verify_failed', code: error.code ?? null, status: error.status ?? null }),
    )
    if (error.code === 'over_request_rate_limit' || error.status === 429) {
      return { error: 'Too many attempts. Please wait a few minutes and try again.' }
    }
    if (error.name === 'AuthRetryableFetchError' || error.status === 0 || (error.status ?? 0) >= 500) {
      return { error: 'We could not reach the sign-in service. Please try again in a moment.' }
    }
    return { error: 'That code is wrong or has expired. Check the latest email, or send a new code.' }
  }

  // As with a password: a verified code without a session would land on a page
  // that bounces straight back here.
  if (!data.session) return { error: 'Could not start a session. Please try again.' }

  revalidatePath('/', 'layout')
  redirect(await destinationAfterSignIn(data.session.user.id, field(form, 'next')))
}

export async function signOutAction(): Promise<void> {
  if (isSupabaseConfigured()) {
    const supabase = await serverClient()
    await supabase.auth.signOut()
  }

  // The workspace preference belongs to whoever just left. It is only ever
  // honoured when it matches a membership the database returned, so a leftover
  // cannot grant anything — but on a shared browser it is still one account's
  // organization id sitting in the next person's cookie jar.
  const store = await cookies()
  store.delete(ACTIVE_ORG_COOKIE)

  revalidatePath('/', 'layout')
  redirect('/login')
}

export async function requestPasswordResetAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const email = field(form, 'email').toLowerCase()
  if (!email || !email.includes('@')) return { error: 'Enter a valid email address.' }

  const limited = await authLimit('reset', email)
  if (limited) return { error: limited }

  const supabase = await serverClient()
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: absoluteUrl('/auth/callback?next=/reset-password'),
  })

  // Always the same answer, whether or not that address has an account.
  return { notice: 'If that address has an account, a reset link is on its way.' }
}

export async function updatePasswordAction(form: FormData): Promise<AuthResult> {
  if (!isSupabaseConfigured()) return NOT_CONFIGURED

  const password = field(form, 'password')
  const confirm = field(form, 'confirmPassword')
  if (password.length < 8) return { error: 'Use a password of at least 8 characters.' }
  if (password !== confirm) return { error: 'Those passwords do not match.' }

  const supabase = await serverClient()

  // The reset link put a recovery session in place; without one this is someone
  // opening the page directly and must not be allowed to set a password.
  const { data } = await supabase.auth.getUser()
  if (!data.user) return { error: 'This reset link has expired. Request a new one.' }

  const { error } = await supabase.auth.updateUser({ password })
  if (error) return { error: error.message }

  revalidatePath('/', 'layout')
  redirect('/app')
}

/** Starts the Google round trip. Returns nothing — it redirects to Google. */
export async function signInWithGoogleAction(form: FormData): Promise<void> {
  if (!isSupabaseConfigured()) redirect('/login?error=unavailable')

  const next = safeNextPath(field(form, 'next'))
  const supabase = await serverClient()
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: absoluteUrl(`/auth/callback?next=${encodeURIComponent(next)}`) },
  })

  if (error || !data.url) redirect('/login?error=google')
  redirect(data.url)
}
