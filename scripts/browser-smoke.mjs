import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { landingBrowserSmoke } from './landing-browser-smoke.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright')

export async function browserSmoke(base, primary, secondary) {
  await mkdir('test-results', { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await context.addInitScript(({ origin, ids }) => {
      if (location.origin === origin) {
        for (const id of ids) localStorage.setItem('fitsy:onboarding:' + id + ':v1', 'complete')
      }
    }, { origin: base, ids: [primary.userId, secondary.userId] })
    const setSession = cookie => context.addCookies(cookie.split('; ').map(pair => {
      const index = pair.indexOf('=')
      return { name: pair.slice(0, index), value: pair.slice(index + 1), url: base, httpOnly: true, sameSite: 'Lax' }
    }))
    await setSession(primary.cookie)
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

    const openAddPanel = async () => {
      // Nút mở khung "Thêm món" ngay trong trang Tủ đồ.
      await page.getByRole('button', { name: 'Thêm món', exact: true }).click()
      const panel = page.getByRole('region', { name: 'Thêm món' })
      await panel.locator('button:not([disabled])[aria-label*="ảnh: Mặt trước"]').waitFor()
      return panel
    }
    const closeAddPanel = () => page.getByRole('button', { name: 'Đóng khung thêm món' }).click()
    const panel = await openAddPanel()
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64')
    await panel.getByLabel('Tệp ảnh: Mặt trước').setInputFiles({ name: 'ao-trang.png', mimeType: 'image/png', buffer: image })
    await panel.getByAltText('Mặt trước, ảnh gốc').waitFor()
    await panel.screenshot({ path: 'test-results/wardrobe-photos-mobile.png' })
    // Ảnh chưa tách nền không được giữ lại: mở lại là khung trống.
    await closeAddPanel()
    await openAddPanel()
    assert.equal(await panel.getByAltText('Mặt trước, ảnh gốc').count(), 0)
    await closeAddPanel()

    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(base + '/bo-do-cua-toi', { waitUntil: 'domcontentloaded' })
    const outfitSearch = page.getByRole('searchbox', { name: 'Tìm bộ đồ đã lưu' })
    await outfitSearch.fill('ao so mi')
    await page.getByText('1 bộ phù hợp', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/outfit-search-desktop.png', fullPage: true })
    const checkOutfitPhoto = async () => {
      const thumbnail = page.getByAltText('Ảnh mặt trước', { exact: true }).first()
      const decoded = async locator => {
        await locator.waitFor({ state: 'visible', timeout: 10_000 })
        await locator.evaluate(async image => { await image.decode() })
        assert.ok(await locator.evaluate(image => image.naturalWidth > 0 && image.naturalHeight > 0 && image.clientWidth > 0 && image.clientHeight > 0))
      }
      await decoded(thumbnail)
      await thumbnail.click()
      const viewer = page.getByRole('dialog', { name: 'Xem ảnh phóng to' })
      await decoded(viewer.getByRole('img', { name: /mặt trước/i }))
      await page.screenshot({ path: 'test-results/outfit-preview-' + page.viewportSize().width + '.png' })
      await viewer.getByRole('button', { name: 'Đóng' }).click()
      await viewer.waitFor({ state: 'hidden' })
    }
    await checkOutfitPhoto()
    await page.setViewportSize({ width: 360, height: 800 })
    await checkOutfitPhoto()
    await page.goto(base + '/chinh-sach?muc=partners', { waitUntil: 'domcontentloaded' })
    await page.getByRole('link', { name: 'Dành cho đối tác' }).click()
    await page.getByRole('heading', { name: 'Công cụ cho đối tác Fitsy' }).waitFor()
    const price = page.getByRole('spinbutton', { name: /Giá thực thu/ })
    await price.fill('350000')
    assert.equal(await price.inputValue(), '350000')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false, 'Partner tools must fit a narrow screen.')
    await page.getByRole('combobox', { name: 'Ngôn ngữ' }).selectOption('en')
    await page.getByRole('heading', { name: 'Tools for Fitsy partners' }).waitFor()
    await page.getByRole('spinbutton', { name: /Sale price/ }).waitFor()
    assert.deepEqual(errors, [], 'The built prototype must not have browser runtime errors.')
    await context.close()
    await landingBrowserSmoke(browser, base)
  } finally { await browser.close() }
}
