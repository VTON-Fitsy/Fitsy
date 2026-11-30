import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { landingBrowserSmoke } from './landing-browser-smoke.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright')

export async function browserSmoke(base, cookie, userId) {
  await mkdir('test-results', { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await context.addInitScript(({ origin, id }) => {
      if (location.origin === origin) localStorage.setItem('fitsy:onboarding:' + id + ':v1', 'complete')
    }, { origin: base, id: userId })
    await context.addCookies(cookie.split('; ').map(pair => {
      const index = pair.indexOf('=')
      return { name: pair.slice(0, index), value: pair.slice(index + 1), url: base, httpOnly: true, sameSite: 'Lax' }
    }))
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base + '/phong-thu', { waitUntil: 'networkidle' })
    await page.locator('#root').waitFor({ state: 'visible' })
    await page.getByRole('main').first().waitFor({ state: 'visible', timeout: 20_000 })
    await page.getByRole('heading', { name: 'Tạo ảnh thử đồ', exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/prototype-desktop.png', fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/prototype-mobile-web.png', fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false, 'Mobile viewport must not scroll horizontally.')
    await page.goto(base + '/tu-do', { waitUntil: 'domcontentloaded' })
    const closetSearch = page.getByRole('searchbox', { name: 'Tìm trong tủ đồ' })
    await closetSearch.fill('tui deo vai')
    await page.getByRole('button', { name: 'Chọn Túi đeo vai' }).waitFor()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Áo trong', exact: true }).click()
    await page.getByText('0 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Tất cả', exact: true }).click()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/closet-search-mobile.png', fullPage: true })
    await closetSearch.press('Escape')
    assert.equal(await closetSearch.inputValue(), '')

    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(base + '/bo-do-cua-toi', { waitUntil: 'domcontentloaded' })
    const outfitSearch = page.getByRole('searchbox', { name: 'Tìm bộ đồ đã lưu' })
    await outfitSearch.fill('ao so mi')
    await page.getByText('1 bộ phù hợp', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/outfit-search-desktop.png', fullPage: true })
    assert.deepEqual(errors, [], 'The built prototype must not have browser runtime errors.')
    await context.close()
    await landingBrowserSmoke(browser, base)
  } finally { await browser.close() }
}
