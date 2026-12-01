import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PageFrame } from '../components/PageFrame'
import { useAuth } from '../auth/auth-context'
import { isPasswordRecoveryRedirect, supabase } from '../lib/supabase'

export function ResetPasswordPage() {
  const { user } = useAuth()
  const [checking, setChecking] = useState(true)
  const [recoveryUserId, setRecoveryUserId] = useState<string | null>(null)
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const canReset = Boolean(recoveryUserId && user?.id === recoveryUserId)

  useEffect(() => {
    let active = true
    const checkLink = async () => {
      try {
        if (!supabase || !isPasswordRecoveryRedirect) return
        const { error } = await supabase.auth.initialize()
        if (error) return
        const { data, error: sessionError } = await supabase.auth.getSession()
        if (active && !sessionError) setRecoveryUserId(data.session?.user.id ?? null)
      } catch {
        if (active) setMessage('Unable to verify your reset link. Please request a new link and try again.')
      } finally {
        if (active) setChecking(false)
      }
    }
    void checkLink()
    return () => { active = false }
  }, [])

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !canReset || busy) return
    if (password.length < 8) {
      setMessage('Password must contain at least 8 characters.')
      return
    }
    if (password !== confirmation) {
      setMessage('The two passwords do not match.')
      return
    }
    setBusy(true)
    setMessage('')
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) throw error
      setPassword('')
      setConfirmation('')
      setSaved(true)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to reset your password. Please request a new reset link and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageFrame showSchoolCarousel={false} showIntroSections={false} pageName="ACCOUNT" pageStatement="Participant account">
      <section className="utility-page page-width" data-reveal>
        <div className="utility-heading">
          <p className="section-kicker">PARTICIPANT ACCOUNT</p>
          <h1>Reset your password</h1>
        </div>
        <div className="auth-panel">
          {checking ? <p role="status">Checking your reset link...</p> : saved ? (
            <div className="utility-notice">
              <p role="status">Your password has been updated. Use your new password the next time you sign in.</p>
              <Link className="pill-action-link" to="/account">Continue to Account</Link>
            </div>
          ) : !canReset ? (
            <div className="utility-notice">
              <p role="alert">{message || 'This password reset link is invalid or has expired. Please request a new link.'}</p>
              <Link className="pill-action-link" to="/login?mode=forgot">Request a new reset link</Link>
            </div>
          ) : (
            <form className="utility-form" onSubmit={handleSubmit}>
              <p>Set a new password for {user?.email}. Use at least 8 characters.</p>
              <label>
                <span>New password</span>
                <input type="password" autoComplete="new-password" minLength={8} required disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} />
              </label>
              <label>
                <span>Confirm new password</span>
                <input type="password" autoComplete="new-password" minLength={8} required disabled={busy} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
              </label>
              {message ? <p className="form-message" role="alert">{message}</p> : null}
              <button className="pill-action-link utility-primary-button" type="submit" disabled={busy}>
                <strong>{busy ? 'Saving...' : 'Save new password'}</strong>
              </button>
              <Link to="/login?mode=forgot">Request a new reset link</Link>
            </form>
          )}
        </div>
      </section>
    </PageFrame>
  )
}
