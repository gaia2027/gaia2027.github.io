import { ChangeEvent, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/auth-context'
import { PageFrame } from '../components/PageFrame'
import { SubmissionEditor } from '../components/SubmissionEditor'
import { RegistrationPayment } from '../components/RegistrationPayment'
import { countries } from '../data/countries'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types/backend'

const emptyProfile = (userId: string, email: string): Profile => ({
  user_id: userId,
  title: '',
  first_name: '',
  last_name: '',
  gender: '',
  institution: '',
  department: '',
  country_region: '',
  contact_email: email,
})

export function AccountPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [activePanel, setActivePanel] = useState<'submission' | 'registration'>('registration')
  const [isAdmin, setIsAdmin] = useState(false)
  const [busy, setBusy] = useState(true)
  const [message, setMessage] = useState('')

  useEffect(() => {
    const client = supabase
    if (!user || !client) return
    let active = true

    const loadAccount = async () => {
      setBusy(true)
      const [profileResult, adminResult] = await Promise.all([
        client.from('profiles').select('*').eq('user_id', user.id).maybeSingle(),
        client.rpc('is_admin'),
      ])
      if (!active) return

      const nextProfile = (profileResult.data as Profile | null) ?? emptyProfile(user.id, user.email ?? '')
      nextProfile.first_name ||= user.user_metadata?.first_name || ''
      nextProfile.last_name ||= user.user_metadata?.last_name || ''
      setProfile(nextProfile)
      setIsAdmin(Boolean(adminResult.data))
      setMessage(profileResult.error ? profileResult.error.message : '')
      setBusy(false)
    }

    loadAccount()
    return () => { active = false }
  }, [user])

  const handleChange = (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = event.target
    setProfile((current) => current ? { ...current, [name]: value } : current)
  }

  const handleSignOut = async () => {
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Sign out failed.')
    }
  }

  if (!user || !profile || busy && !profile) {
    return <div className="utility-loading">Loading account...</div>
  }

  const fullName = [profile.first_name.trim(), profile.last_name.trim()].filter(Boolean).join(' ')

  const profileFields = (
          <div className="profile-grid">
            <label>
              <span>Title</span>
              <select name="title" value={profile.title} onChange={handleChange}>
                <option value="">Select title</option>
                <option>Prof.</option><option>Dr.</option><option>Mr.</option><option>Ms.</option><option>Mx.</option><option>Other</option>
              </select>
            </label>
            <label>
              <span>Gender</span>
              <select name="gender" value={profile.gender} onChange={handleChange}>
                <option value="">Select gender</option>
                <option>Female</option><option>Male</option><option>Non-binary</option><option>Other</option><option>Prefer not to say</option>
              </select>
            </label>
            <label>
              <span>First name</span>
              <input name="first_name" value={profile.first_name} onChange={handleChange} />
            </label>
            <label>
              <span>Last name</span>
              <input name="last_name" value={profile.last_name} onChange={handleChange} />
            </label>
            <label>
              <span>School / Institution</span>
              <input name="institution" value={profile.institution} onChange={handleChange} />
            </label>
            <label>
              <span>Department</span>
              <input name="department" value={profile.department} onChange={handleChange} />
            </label>
            <label>
              <span>Country / Region</span>
              <select name="country_region" value={profile.country_region} onChange={handleChange}>
                <option value="">Select country or region</option>
                {countries.map((country) => <option value={country} key={country}>{country}</option>)}
              </select>
            </label>
            <label>
              <span>Contact email</span>
              <input type="email" name="contact_email" value={profile.contact_email} onChange={handleChange} required />
            </label>
          </div>
  )

  return (
    <PageFrame showSchoolCarousel={false} showIntroSections={false} pageName="ACCOUNT" pageStatement="Participant account">
      <section className="utility-page page-width" data-reveal>
        <div className="utility-heading account-heading">
          <div>
            <p className="section-kicker">PERSONAL PROFILE</p>
            <h1>Welcome{fullName ? `, ${fullName}` : ''}</h1>
            <p>Signed in as {user.email}</p>
          </div>
          <button className="text-action" type="button" onClick={handleSignOut}>Sign out</button>
        </div>

        <div className="profile-actions account-panel-actions">
          <button className="pill-action-link" type="button" onClick={() => setActivePanel('registration')} aria-pressed={activePanel === 'registration'} aria-controls="account-registration">
            <span className="pill-link-icon" aria-hidden="true">→</span>
            <strong>Registration &amp; Payment</strong>
          </button>

          <button className="pill-action-link" type="button" onClick={() => setActivePanel('submission')} aria-pressed={activePanel === 'submission'} aria-controls="account-submission">
            <span className="pill-link-icon" aria-hidden="true">✎</span>
            <strong>Edit my submission</strong>
          </button>
          {isAdmin ? <Link className="pill-action-link" to="/admin"><span className="pill-link-icon" aria-hidden="true">→</span><strong>Admin dashboard</strong></Link> : null}
        </div>

        {message && <p className="form-message" role="status">{message}</p>}
        <div id="account-submission" hidden={activePanel !== 'submission'}>
          <SubmissionEditor participantName={fullName} />
        </div>
        <div id="account-registration" hidden={activePanel !== 'registration'}>
          <RegistrationPayment key={user.id} userId={user.id} email={user.email || ''} profile={profile} profileFields={profileFields} />
        </div>
      </section>
    </PageFrame>
  )
}
