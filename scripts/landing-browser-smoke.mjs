import assert from 'node:assert/strict'

/** Trang landing hiện tại: sàn diễn, xấp thẻ tính năng, đổi ngôn ngữ vi/en, giao diện tối, không tràn ngang. */
export async function landingBrowserSmoke(browser, base) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    const footer = page.locator('#page-footer')
    const language = footer.getByRole('combobox')
    assert.match(await page.title(), /Fitsy/)
    await page.getByRole('heading', { name: /Phòng thử đồ ảo/i }).waitFor()

    // Sàn diễn: trên desktop (chuột) không có nút Bộ trước/Bộ sau; phím → trên sân khấu chuyển sang bộ thứ 2.
    // Giảm chuyển động thì sàn diễn không tự chuyển bộ, nên số thứ tự ổn định.
    const stage = page.getByRole('group', { name: /^Sàn diễn · / })
    await stage.waitFor()
    assert.match(await stage.getAttribute('aria-label'), / 1\/\d+$/)
    await stage.focus()
    await page.keyboard.press('ArrowRight')
    await page.getByRole('group', { name: / 2\/\d+$/ }).waitFor()

    // Xấp thẻ tính năng: phím mũi tên chuyển thẻ (giảm chuyển động nên đổi ngay).
    const deck = page.getByRole('region', { name: 'Thẻ tính năng' })
    await deck.scrollIntoViewIfNeeded()
    await page.getByText('04 / 07', { exact: true }).waitFor()
    await deck.focus()
    await page.keyboard.press('ArrowRight')
    await page.getByText('05 / 07', { exact: true }).waitFor()
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: 'test-results/landing-desktop.png', fullPage: true })

    for (const [locale, heading] of [
      ['vi', 'Từ tủ đồ đến bộ phối của bạn'],
      ['en', 'From your wardrobe to your next outfit'],
    ]) {
      await language.selectOption(locale)
      await page.getByRole('heading', { name: heading }).waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), locale)
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          'Landing contents must fit the viewport at every tested width and language.')
      }
    }
    // Ngôn ngữ đã chọn được giữ sau khi tải lại.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'From your wardrobe to your next outfit' }).waitFor()
    assert.equal(await language.inputValue(), 'en')
    await page.getByRole('switch', { name: 'Dark theme' }).click()
    assert.equal(await page.locator('.fitsy-landing').getAttribute('data-night'), 'true')
    assert.deepEqual(errors, [])
  } finally { await context.close() }

  const touch = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  })
  try {
    const page = await touch.newPage()
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: /Phòng thử đồ ảo/i }).waitFor()
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      'Landing must not scroll horizontally on a phone.')
    // Điện thoại không có nút mũi tên Bộ trước/Bộ sau: chạm nửa phải sân khấu để sang bộ sau.
    assert.equal(await page.getByRole('button', { name: 'Bộ sau', exact: true }).isVisible(), false,
      'Runway arrows must be hidden on a phone.')
    const stage = page.getByRole('group', { name: /^Sàn diễn · .* 1\/\d+$/ })
    const box = await stage.boundingBox()
    await stage.tap({ position: { x: box.width * 0.8, y: box.height * 0.4 } })
    await page.getByRole('group', { name: /^Sàn diễn · .* 2\/\d+$/ }).waitFor()
    await page.screenshot({ path: 'test-results/landing-mobile.png', fullPage: true })
  } finally { await touch.close() }
}
