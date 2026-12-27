import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { api, UNAUTHORIZED_EVENT } from '../lib/api'
import type { AuthSession } from '../types/periods'
import { Logo } from './Logo'

export interface SessionInfo {
  /** True when the dashboard is behind a password. */
  passwordRequired: boolean
  /** ISO timestamp when the current login expires, if known. */
  expiresAt?: string
  logout: () => void
}

type GateState =
  | { kind: 'loading' }
  | { kind: 'open'; session: AuthSession }
  | { kind: 'login'; reason?: string; timeoutSeconds?: number }
  | { kind: 'unreachable'; message: string }

/**
 * AuthGate checks the session before rendering the dashboard. When a password is
 * configured and there is no valid session (or it expires), it shows a login screen.
 * The session itself lives in an HttpOnly cookie, so no secret is kept in JS or storage.
 */
export function AuthGate({ children }: { children: (info: SessionInfo) => ReactNode }) {
  const [state, setState] = useState<GateState>({ kind: 'loading' })
  const expiryTimer = useRef<number | null>(null)

  const clearTimer = () => {
    if (expiryTimer.current !== null) {
      window.clearTimeout(expiryTimer.current)
      expiryTimer.current = null
    }
  }

  const check = useCallback(async (reasonIfLocked?: string) => {
    try {
      const session = await api.getSession()
      if (session.password_required && !session.authenticated) {
        setState({ kind: 'login', reason: reasonIfLocked, timeoutSeconds: session.session_timeout_seconds })
      } else {
        setState({ kind: 'open', session })
      }
    } catch (err) {
      setState({ kind: 'unreachable', message: err instanceof Error ? err.message : 'Server unreachable' })
    }
  }, [])

  useEffect(() => {
    void check()
  }, [check])

  // Any 401 from the API (or an SSE session_expired event) re-checks the session.
  useEffect(() => {
    const onUnauthorized = () => void check('Your session expired. Sign in again.')
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [check])

  // Lock the UI exactly when the cookie expires, even if no request fails first.
  useEffect(() => {
    clearTimer()
    if (state.kind !== 'open' || !state.session.password_required || !state.session.expires_at) return
    const ms = new Date(state.session.expires_at).getTime() - Date.now()
    expiryTimer.current = window.setTimeout(
      () => void check('Your session expired. Sign in again.'),
      Math.max(0, ms),
    )
    return clearTimer
  }, [state, check])

  const logout = useCallback(async () => {
    try {
      await api.logout()
    } finally {
      await check()
    }
  }, [check])

  if (state.kind === 'loading') {
    return <div className="min-h-screen ledger-canvas" aria-busy="true" />
  }
  if (state.kind === 'unreachable') {
    return (
      <CenteredCard title="Can't reach Periods">
        <p className="text-[13px] text-[var(--ink-3)]">{state.message}</p>
        <button type="button" className="btn btn-ink w-full" onClick={() => void check()}>
          Retry
        </button>
      </CenteredCard>
    )
  }
  if (state.kind === 'login') {
    return <LoginScreen reason={state.reason} timeoutSeconds={state.timeoutSeconds} onSuccess={() => void check()} />
  }

  return (
    <>
      {children({
        passwordRequired: state.session.password_required,
        expiresAt: state.session.expires_at,
        logout: () => void logout(),
      })}
    </>
  )
}

function CenteredCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen ledger-canvas flex items-center justify-center px-5">
      <div className="w-full max-w-[380px] rule shadow-hard bg-[var(--paper-bright)] animate-pop-in">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b-[1.5px] border-[var(--line)] bg-[var(--paper-dim)]">
          <Logo size={24} />
          <h1 className="font-display text-[17px]">{title}</h1>
        </div>
        <div className="p-6 space-y-5">{children}</div>
      </div>
    </div>
  )
}

function LoginScreen({
  reason,
  timeoutSeconds,
  onSuccess,
}: {
  reason?: string
  timeoutSeconds?: number
  onSuccess: () => void
}) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.loginWithPassword(password)
      setPassword('')
      onSuccess()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <CenteredCard title="Periods">
      {reason && (
        <p className="text-[12.5px] px-3 py-2 bg-[var(--sun)] rule" role="status">
          {reason}
        </p>
      )}
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-[12px] font-semibold">Password</span>
          <input
            type="password"
            className="input"
            autoComplete="current-password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="text-[12.5px] text-[var(--danger)]" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || !password} className="btn btn-ink w-full">
          {busy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
      <p className="font-mono-tech text-[10px] uppercase tracking-[0.1em] text-[var(--ink-3)]">
        Sessions sign out automatically after {formatTimeout(timeoutSeconds ?? 1800)}
      </p>
    </CenteredCard>
  )
}

function formatTimeout(seconds: number): string {
  if (seconds % 3600 === 0) {
    const h = seconds / 3600
    return `${h} hour${h === 1 ? '' : 's'}`
  }
  const m = Math.round(seconds / 60)
  return `${m} minute${m === 1 ? '' : 's'}`
}
