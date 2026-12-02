import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const names = ['Matthew Coop', 'Hehua Zhu', 'Wei Wu', 'Catherine O’Sullivan', 'Itai Einav']
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1100 }, reducedMotion: 'reduce' })
  page.on('pageerror', error => errors.push(error.message))
  await page.route('https://*.supabase.co/**', route => route.abort())
  await page.goto(`${process.env.TEST_BASE_URL || 'http://127.0.0.1:5173'}/workshop`)
  const grid = page.locator('.keynote-speaker-grid')
  await grid.scrollIntoViewIfNeeded()
  assert.deepEqual(await grid.locator('h3').allTextContents(), names)
  assert.equal(await grid.getByText(/KEYNOTE \d+/).count(), 0)
  assert.equal(await page.getByRole('button', { name: /autoplay/i }).count(), 0)
  assert.equal(await grid.evaluate(e => getComputedStyle(e).overflowY), 'hidden')
  const extraOverflow = await grid.evaluate(e => {
    const first = e.firstElementChild.getBoundingClientRect()
    const last = e.lastElementChild.getBoundingClientRect()
    return e.scrollWidth - (last.right - first.left)
  })
  assert.ok(Math.abs(extraOverflow) < 2, `Decorative overflow adds a false final scroll stop: ${extraOverflow}px`)
  const cardWidth = await grid.locator('.keynote-speaker-card').first().evaluate(e => e.getBoundingClientRect().width)
  const trackWidth = await grid.evaluate(e => e.clientWidth)
  assert.ok(Math.abs(cardWidth * 3 + 48 - trackWidth) < 2)
  for (const photo of await grid.locator('.keynote-speaker-photo').all()) {
    await photo.scrollIntoViewIfNeeded()
    await photo.evaluate(img => img.complete ? Promise.resolve() : new Promise(resolve => img.addEventListener('load', resolve, { once: true })))
    assert.ok(await photo.evaluate(img => img.naturalWidth > 0))
  }
  await grid.evaluate(e => e.scrollTo({ left: 0, behavior: 'instant' }))
  const boxes = await grid.locator('.keynote-speaker-card').evaluateAll(cards => cards.map(card => ({ x: card.getBoundingClientRect().x, y: card.getBoundingClientRect().y })))
  for (let i = 1; i < boxes.length; i++) {
    assert.ok(boxes[i].x > boxes[i-1].x)
    assert.equal(boxes[i].y, boxes[0].y)
  }
  await grid.screenshot({ path: 'output/keynote-speakers-desktop.local.png' })
  await page.getByRole('button', { name: 'Next keynote speaker', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.keynote-speaker-grid').scrollLeft > 50)
  await page.getByRole('button', { name: 'Previous keynote speaker', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.keynote-speaker-grid').scrollLeft < 2)
  await page.getByRole('button', { name: 'Previous keynote speaker', exact: true }).click()
  await page.waitForFunction(() => { const e = document.querySelector('.keynote-speaker-grid'); return e.scrollLeft >= e.scrollWidth - e.clientWidth - 2 })
  await page.getByRole('button', { name: 'Next keynote speaker', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.keynote-speaker-grid').scrollLeft < 2)
  for (const name of names) {
    const button = page.getByRole('button', { name: `View details for ${name}`, exact: true })
    await button.click()
    const dialog = page.getByRole('dialog', { name, exact: true })
    await dialog.waitFor()
    assert.ok((await dialog.locator('section[aria-label="Biography"]').innerText()).length > 120)
    if (name === 'Hehua Zhu') {
      assert.equal(await dialog.locator('section[aria-label="Abstract"]').count(), 0)
      assert.ok((await dialog.innerText()).includes('The lecture title and abstract will be announced later.'))
    } else {
      assert.ok((await dialog.locator('section[aria-label="Abstract"]').innerText()).length > 400)
    }
    if (name === 'Matthew Coop') await dialog.screenshot({ path: 'output/keynote-speaker-details.local.png' })
    await page.keyboard.press('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.equal(await button.evaluate(e => e === document.activeElement), true)
  }
  assert.equal(await page.locator('[aria-label="Invited speaker groups"] .keynote-carousel-slide').count(), 2)
  assert.equal(await page.locator('[aria-label="Invited speaker groups"] .spotlight-card').count(), 6)
  await page.setViewportSize({ width: 390, height: 844 })
  await grid.scrollIntoViewIfNeeded()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  assert.equal(await grid.evaluate(e => e.scrollWidth > e.clientWidth), true)
  assert.ok(Math.abs(await grid.locator('.keynote-speaker-card').first().evaluate(e => e.getBoundingClientRect().width) - await grid.evaluate(e => e.clientWidth)) < 2)
  await page.screenshot({ path: 'output/keynote-speakers-mobile.local.png' })
  await page.getByRole('button', { name: 'View details for Itai Einav', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Itai Einav', exact: true })
  await dialog.waitFor()
  assert.equal(await dialog.evaluate(e => e.scrollWidth <= e.clientWidth), true)
  await dialog.screenshot({ path: 'output/keynote-details-mobile.local.png' })
  await dialog.getByRole('button', { name: 'Close', exact: false }).click()
  await dialog.waitFor({ state: 'hidden' })
  for (const width of [1600, 1440, 1100, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await grid.evaluate(e => e.scrollTo({ left: 0, behavior: 'instant' }))
    const geometry = await grid.evaluate(e => {
      const first = e.firstElementChild.getBoundingClientRect()
      const last = e.lastElementChild.getBoundingClientRect()
      const gap = parseFloat(getComputedStyle(e).columnGap)
      return { step: first.width + gap, visible: Math.round((e.clientWidth + gap) / (first.width + gap)), end: e.scrollWidth - e.clientWidth, contentEnd: last.right - first.left - e.clientWidth }
    })
    assert.ok(Math.abs(geometry.end - geometry.contentEnd) < 2, `Extra trailing space at ${width}px`)
    for (let i = 1; i <= names.length - geometry.visible; i++) {
      await page.getByRole('button', { name: 'Next keynote speaker', exact: true }).click()
      const actual = await grid.evaluate(e => e.scrollLeft)
      assert.ok(Math.abs(actual - Math.min(i * geometry.step, geometry.end)) < 2, `Wrong stop ${i} at ${width}px`)
    }
    await page.getByRole('button', { name: 'Next keynote speaker', exact: true }).click()
    assert.ok(await grid.evaluate(e => e.scrollLeft < 2), `Must wrap without an extra small step at ${width}px`)
  }
  const auto = await browser.newPage({ viewport: { width: 1600, height: 1100 } })
  auto.on('pageerror', error => errors.push(error.message))
  await auto.route('https://*.supabase.co/**', route => route.abort())
  await auto.goto(`${process.env.TEST_BASE_URL || 'http://127.0.0.1:5173'}/workshop`)
  const autoGrid = auto.locator('.keynote-speaker-grid')
  await autoGrid.scrollIntoViewIfNeeded()
  await auto.waitForFunction(() => document.querySelector('.keynote-speaker-grid').scrollLeft > 50, null, { timeout: 7000 })
  await autoGrid.hover()
  // Wait for the in-flight smooth scroll, then check that a full interval stays paused.
  await auto.waitForTimeout(800)
  const pausedPosition = await autoGrid.evaluate(e => e.scrollLeft)
  await auto.waitForTimeout(4300)
  assert.equal(await autoGrid.evaluate(e => e.scrollLeft), pausedPosition)
  await auto.mouse.move(0, 0)
  await auto.waitForFunction(position => Math.abs(document.querySelector('.keynote-speaker-grid').scrollLeft - position) > 50, pausedPosition, { timeout: 7000 })
  await auto.getByRole('button', { name: 'Next keynote speaker', exact: true }).click()
  await auto.waitForTimeout(1100)
  const clickedPosition = await autoGrid.evaluate(e => e.scrollLeft)
  await auto.mouse.move(0, 0)
  await auto.waitForFunction(position => Math.abs(document.querySelector('.keynote-speaker-grid').scrollLeft - position) > 50, clickedPosition, { timeout: 7000 })
  assert.deepEqual(errors, [])
  console.log('PASS: speaker order; no numbered labels or autoplay button; horizontal scrolling only; three desktop cards/one mobile card; next/previous/wrap; hover pauses and leaving resumes autoplay; portraits/details; keyboard/focus; unchanged invited speakers.')
} finally {
  await browser.close()
}
