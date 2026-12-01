import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Profile } from '../types/backend'
import './registration-payment.css'

const paymentUrl = 'https://epay.cityu.edu.hk/cityuhkeventpay'
const secretaryEmail = 'zhirenzhu2@um.cityu.edu.hk'
const options = {
  regular: { label: 'Regular Participants', amount: 4000 },
  student: { label: 'Student Participants', amount: 3000 },
}
type Category = keyof typeof options
type Registration = { id: number; name: string; email: string; institution: string; category: Category; payment_status: 'pending' | 'paid' }
const registrationId = (id: number) => 'GAIA2027-' + String(id).padStart(6, '0')

export function RegistrationPayment({ userId, email, profile, profileFields }: {
  userId: string; email: string; profile: Profile; profileFields: ReactNode
}) {
  const [registration, setRegistration] = useState<Registration | null>(null)
  const [category, setCategory] = useState<Category>('regular')
  const [editing, setEditing] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [error, setError] = useState('')
  const paymentCategory = editing ? category : registration?.category || category
  const selected = options[paymentCategory]
  const paymentReady = Boolean(registration && !editing && !loading && !loadFailed)
  const canPay = paymentReady && registration?.payment_status !== 'paid'

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        if (!supabase) throw new Error('Account service is unavailable.')
        const { data, error } = await supabase.from('conference_registrations')
          .select('id,name,email,institution,category,payment_status').eq('user_id', userId).maybeSingle()
        if (error) throw error
        if (!active) return
        setRegistration(data as Registration | null)
        setCategory(data?.category || 'regular')
        setEditing(!data)
      } catch {
        if (active) {
          setLoadFailed(true)
          setError('Unable to load your registration. Please refresh the page or contact the secretary before paying.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [userId])

  const register = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || loading || loadFailed || saving) return
    if (![profile.first_name, profile.last_name].some(value => value.trim()) || !profile.institution.trim()) {
      setError('Please enter your name and institution.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const { data, error } = await supabase.rpc('save_conference_registration', {
        p_profile: profile, p_category: category,
      }).single()
      if (error) throw error
      if (!data) throw new Error('Registration was not saved. Please try again.')
      setRegistration(data as Registration)
      setCategory((data as Registration).category)
      setEditing(false)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to save your registration. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const emailReceipt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!registration || !paymentReady) return
    const data = new FormData(event.currentTarget)
    const number = String(data.get('receiptNumber')).trim()
    if (!number) { setError('Please enter the receipt number shown on your receipt.'); return }
    const receiptBody = [
    'Dear Conference Secretary,',
    'Please find my GAIA 2027 payment receipt attached.',
    'Registration ID: ' + registrationId(registration.id),
    'Name: ' + registration.name,
    'Email: ' + registration.email,
    'Participant category: ' + selected.label,
    'Receipt number: ' + number,
    'Amount (HKD): ' + String(data.get('amount')),
    '', 'Please attach the receipt before sending.',
    ].join('\n')
    setError('')
    window.location.href = 'mailto:' + secretaryEmail + '?subject=' + encodeURIComponent('GAIA 2027 payment receipt — ' + registrationId(registration.id)) + '&body=' + encodeURIComponent(receiptBody)
  }

  return (
    <section className="registration-payment" aria-label="Conference registration and payment">

      <h2>Registration &amp; Payment</h2>
      <ol className="payment-steps"><li>1. Register</li><li>2. Pay via CityUHK</li><li>3. Email your receipt</li></ol>
      <p className="payment-status" role="status">
        <strong>Registration:</strong> {loading ? 'Loading...' : loadFailed ? 'Unable to load' : registration ? 'Saved' : 'Not submitted'}
        <br /><strong>Payment:</strong> {loading || loadFailed ? 'Not available' : !registration ? 'Complete registration first' : registration.payment_status === 'paid' ? 'Paid — verified by the conference team' : 'Awaiting payment confirmation'}
      </p>

      {editing ? (
        <form className="utility-form payment-summary" onSubmit={register}>
          <h3>Step 1 — Personal information &amp; registration</h3>
          <p><strong>Login email:</strong> {email}</p>
          {registration && <p><strong>Registration ID:</strong> {registrationId(registration.id)}</p>}
          <fieldset className="payment-registration-fields" disabled={saving || loading || loadFailed}>
          {profileFields}
          <div className="profile-grid">

            <label><span>Participant category</span>
              <select value={category} onChange={event => setCategory(event.target.value as Category)}>
                <option value="regular">Regular — Early bird HK$4,000</option>
                <option value="student">Student — Early bird HK$3,000</option>
              </select>
            </label>
          </div>
          <p><strong>Early-bird fee:</strong> HK$ {options[category].amount.toLocaleString('en-HK')}</p>
          <div className="payment-link-row">
            <button type="submit" className="pill-action-link utility-primary-button" disabled={saving}>{saving ? 'Saving...' : 'Save'}</button>
            <strong className="payment-event-warning">Please save your registration details before proceeding to Step 2 for payment.</strong>
          </div>
          </fieldset>
        </form>
      ) : registration && <div className="payment-summary">
        <h3>Personal information &amp; registration</h3>
        <p><strong>Name:</strong> {registration.name}</p>
        <p><strong>Login email:</strong> {registration.email}</p>
        <p><strong>School / Institution:</strong> {registration.institution}</p>
        <p><strong>Registration ID:</strong> {registrationId(registration.id)}</p>
        <p><strong>Participant category:</strong> {selected.label}</p>
        <p><strong>Early-bird fee:</strong> HK$ {selected.amount.toLocaleString('en-HK')}</p>
        <button type="button" className="pill-action-link utility-secondary-button" onClick={() => setEditing(true)}>Edit</button>
      </div>}
          <div className="payment-instructions">
            <h3>Step 2 — Pay via CityUHK</h3>
            {!paymentReady && <p>Please save your personal information and registration above to enable payment and receipt email.</p>}
            <div className="payment-link-row">
              {canPay ? <a className="pill-action-link" href={paymentUrl} target="_blank" rel="noopener noreferrer">Proceed to Payment ↗</a> : <button type="button" className="pill-action-link" disabled>{registration?.payment_status === 'paid' ? 'Payment verified' : 'Proceed to Payment ↗'}</button>}
              <strong className="payment-event-warning">Select ACE GAIA2027 — 3rd Geomechanics Alliance In Asia (Ref 307). Do NOT select another conference.</strong>
            </div>
            {canPay ? <a className="about-history-link" href={paymentUrl} target="_blank" rel="noopener noreferrer">{paymentUrl}</a> : <span className="about-history-link">{paymentUrl}</span>}
            <p>Choose the option matching your registration:</p>
            <ul className="payment-options">
              {Object.entries(options).map(([key, option]) => (
                <li key={key} className={key === paymentCategory ? 'selected-payment-option' : ''}>
                  Early Bird Registration Fee for ACE GAIA2027 - 3rd Geomechanics Alliance In Asia - {option.label} (HK${option.amount.toLocaleString('en-HK')}) (Ref 307)
                  {key === paymentCategory && <strong> — YOUR SELECTED CATEGORY</strong>}
                </li>
              ))}
            </ul>
            <p>Opening this link does not confirm payment. If you have already paid, do not pay again; email your receipt instead. These are the early-bird options supplied by the university. If Ref 307 or the matching amount is unavailable, contact the secretary before paying.</p>
          </div>
          <div className="payment-receipt">
            <h3>Step 3 — Email your payment receipt</h3>
            <p>After successful payment, the payer will receive a confirmation email containing a receipt from the university payment service. Please forward that receipt to <a href={'mailto:' + secretaryEmail}>{secretaryEmail}</a>, including your registration ID, full name, receipt number and amount paid (HKD). If someone pays on your behalf, ask them to forward the receipt.</p>
            <form className="utility-form" onSubmit={emailReceipt}>
              <div className="profile-grid">
                <label><span>Receipt number</span><input name="receiptNumber"  required /></label>
                <label><span>Actual amount paid (HKD)</span><input name="amount" type="number" min="0.01" step="0.01"  required /></label>
              </div>
            <div className="payment-link-row">
              <button type="submit" className="pill-action-link utility-secondary-button" disabled={!paymentReady}>Email Your Receipt to the Conference Secretary ↗</button>
              <strong className="payment-event-warning">Please attach your payment receipt to the email.</strong>
            </div>
            </form>
            <p>This opens your email application only. Attach the receipt and send it yourself. Entered receipt details do not prove payment or email delivery; the conference team must verify the receipt before marking a registration Paid.</p>
          </div>
      {error && <p className="form-message" role="alert">{error}</p>}
    </section>
  )
}

