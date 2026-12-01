import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:5173'
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'reset-test@example.com', app_metadata: { provider: 'email' }, user_metadata: {}, created_at: new Date().toISOString() }
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const token = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: user.id, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600 })}.test`
const recoveryHash = new URLSearchParams({ access_token: token, refresh_token: 'mock-refresh', expires_in: '3600', token_type: 'bearer', type: 'recovery' }).toString()
const errors = []

async function setup({ rejectToken = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' })
  const state = { recoveries: [], updates: [], logins: 0, signups: 0, failRecovery: false, failUpdate: false }
  // All backend calls are intercepted: no real email, password or database changes.
  await context.route('https://*.supabase.co/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const respond = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname === '/auth/v1/recover') {
      state.recoveries.push({ body: request.postDataJSON(), redirect: url.searchParams.get('redirect_to') })
      return state.failRecovery ? respond({ msg: 'For security purposes, try again later.', error_code: 'over_email_send_rate_limit' }, 429) : respond({})
    }
    if (url.pathname === '/auth/v1/user') {
      if (rejectToken) return respond({ msg: 'Invalid token' }, 401)
      if (request.method() === 'PUT') {
        state.updates.push(request.postDataJSON())
        if (state.failUpdate) return respond({ msg: 'New password should be different from the old password.', error_code: 'same_password' }, 422)
      }
      return respond(user)
    }
    if (url.pathname === '/auth/v1/token') {
      state.logins++
      return respond({ error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
    }
    if (url.pathname === '/auth/v1/signup') { state.signups++; return respond(user) }
    errors.push(`Unexpected backend request: ${request.method()} ${url.pathname}`)
    return route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  return { context, page, state }
}

try {
  const { context, page, state } = await setup()
  await page.goto(`${base}/login`)
  await page.getByLabel('Email', { exact: true }).fill(user.email)
  await page.getByLabel('Password', { exact: true }).fill('Test-password-123!')
  await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByText('Invalid login credentials', { exact: true }).waitFor()
  assert.equal(state.logins, 1)
  await page.getByRole('button', { name: 'Forgot password?', exact: true }).click()
  assert.equal(await page.locator('input[type=password]').count(), 0)
  assert.equal(await page.getByLabel('Email', { exact: true }).inputValue(), user.email)
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click()
  await page.getByText('If an account exists', { exact: false }).waitFor()
  assert.equal(state.recoveries.length, 1)
  assert.equal(state.recoveries[0].body.email, user.email)
  assert.equal(state.recoveries[0].redirect, `${base}/reset-password/`)
  state.failRecovery = true
  await page.getByRole('button', { name: 'Send reset link', exact: true }).click()
  await page.getByText('For security purposes, try again later.', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Back to sign in', exact: true }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByLabel('First name', { exact: true }).fill('Test')
  await page.getByLabel('Last name', { exact: true }).fill('User')
  await page.getByLabel('Password', { exact: true }).fill('Test-password-123!')
  await page.getByLabel('Confirm password', { exact: true }).fill('Test-password-123!')
  await page.locator('form').getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByText('Registration received.', { exact: false }).waitFor()
  assert.equal(state.signups, 1)
  await context.close()

  for (const suffix of ['', '#error=access_denied&error_code=otp_expired&error_description=Expired', '#type=recovery']) {
    const { context, page, state } = await setup()
    await page.goto(`${base}/reset-password/${suffix}`)
    await page.getByRole('alert').filter({ hasText: 'invalid or has expired' }).waitFor()
    assert.equal(await page.locator('input[type=password]').count(), 0)
    assert.equal(state.updates.length, 0)
    await page.getByRole('link', { name: 'Request a new reset link', exact: true }).click()
    await page.getByRole('heading', { name: 'Forgot your password?', exact: true }).waitFor()
    await context.close()
  }

  const recovery = await setup()
  await recovery.page.goto(`${base}/reset-password/#${recoveryHash}`)
  await recovery.page.getByLabel('New password', { exact: true }).waitFor()
  assert.equal(new URL(recovery.page.url()).hash, '')
  await recovery.page.getByLabel('New password', { exact: true }).fill('short')
  await recovery.page.getByLabel('Confirm new password', { exact: true }).fill('short')
  await recovery.page.getByRole('button', { name: 'Save new password', exact: true }).click()
  assert.equal(await recovery.page.getByLabel('New password', { exact: true }).evaluate(e => e.validity.tooShort), true)
  assert.equal(recovery.state.updates.length, 0)
  await recovery.page.getByLabel('New password', { exact: true }).fill('New-test-password-123!')
  await recovery.page.getByLabel('Confirm new password', { exact: true }).fill('Different-test-password!')
  await recovery.page.getByRole('button', { name: 'Save new password', exact: true }).click()
  await recovery.page.getByText('The two passwords do not match.', { exact: true }).waitFor()
  assert.equal(recovery.state.updates.length, 0)
  await recovery.page.getByLabel('Confirm new password', { exact: true }).fill('New-test-password-123!')
  recovery.state.failUpdate = true
  await recovery.page.getByRole('button', { name: 'Save new password', exact: true }).click()
  await recovery.page.getByText('New password should be different from the old password.', { exact: true }).waitFor()
  assert.equal(await recovery.page.getByRole('link', { name: 'Continue to Account', exact: true }).count(), 0)
  recovery.state.failUpdate = false
  await recovery.page.getByRole('button', { name: 'Save new password', exact: true }).click()
  await recovery.page.getByText('Your password has been updated.', { exact: false }).waitFor()
  assert.equal(recovery.state.updates.at(-1).password, 'New-test-password-123!')
  assert.equal(await recovery.page.locator('input[type=password]').count(), 0)
  // An expired email link must not reuse an already signed-in session.
  await recovery.page.goto('about:blank')
  await recovery.page.goto(`${base}/reset-password/#error=access_denied&error_code=otp_expired`)
  await recovery.page.getByRole('alert').filter({ hasText: 'invalid or has expired' }).waitFor()
  await recovery.page.goto('about:blank')
  await recovery.page.goto(`${base}/reset-password/#type=recovery`)
  await recovery.page.getByRole('alert').filter({ hasText: 'invalid or has expired' }).waitFor()
  await recovery.context.close()

  const invalid = await setup({ rejectToken: true })
  await invalid.page.goto(`${base}/reset-password/#${recoveryHash}`)
  await invalid.page.getByRole('alert').filter({ hasText: 'invalid or has expired' }).waitFor()
  assert.equal(invalid.state.updates.length, 0)
  await invalid.context.close()

  const mobile = await setup()
  await mobile.page.setViewportSize({ width: 390, height: 844 })
  await mobile.page.emulateMedia({ reducedMotion: 'reduce' })
  await mobile.page.goto(`${base}/login?mode=forgot`)
  await mobile.page.getByRole('button', { name: 'Send reset link', exact: true }).waitFor()
  assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await mobile.page.screenshot({ path: 'output/password-reset-request.local.png', fullPage: true })
  await mobile.page.goto(`${base}/reset-password/#${recoveryHash}`)
  await mobile.page.getByLabel('New password', { exact: true }).waitFor()
  assert.equal(await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await mobile.page.screenshot({ path: 'output/password-reset-form.local.png', fullPage: true })
  await mobile.context.close()
  assert.deepEqual(errors, [])
  console.log('PASS: reset request, redirect URL, recovery validation, password validation, save/error states, expired/invalid links, existing-session isolation, login/signup regression and mobile layout. All backend traffic mocked.')
} finally {
  await browser.close()
}
