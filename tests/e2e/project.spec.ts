import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { createBasicCard, createDeck, navigate, openFreshApp, readStoredData } from './helpers'

interface StoredCard {
  id: string
  question: string
  answer: string
  deckId: string
  box: number
  dueAt: number
  reviewCount: number
}

interface StoredReview {
  cardId: string
  known: boolean
  timedOut: boolean
  fromBox: number
  toBox: number
}

interface StoredSession {
  index: number
  correctCount: number
  incorrectCount: number
  completedAt: number | null
}

interface StoredApp {
  cards: StoredCard[]
  reviews: StoredReview[]
  activeSession: StoredSession | null
}

test.describe('Leitner Box - end-to-end acceptance', () => {
  test.beforeEach(async ({ page }) => {
    await openFreshApp(page)
  })

  test('creates, edits, deletes and persists a deck and its flashcards', async ({ page }) => {
    await createDeck(page, 'Automation Deck')
    await page.getByRole('button', { name: 'ویرایش', exact: true }).click()
    await page.locator('input[placeholder="مثلاً زبان انگلیسی"]').fill('Automation Deck Updated')
    await page.getByRole('button', { name: 'ذخیره مجموعه' }).click()
    await expect(page.getByRole('heading', { name: 'Automation Deck Updated', exact: true })).toBeVisible()
    await createBasicCard(page, 'Question original', 'Answer original')
    await createBasicCard(page, 'Question to cascade-delete', 'Cascade answer')

    const row = page.locator('tbody tr').filter({ hasText: 'Question original' })
    await row.locator('button[title="ویرایش"]').click()
    await page.locator('textarea').nth(0).fill('Question edited')
    await page.locator('textarea').nth(1).fill('Answer edited')
    await page.getByRole('button', { name: 'ذخیره کارت' }).click()
    await expect(page.getByText('Question edited', { exact: true })).toBeVisible()

    await page.reload()
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: 'باز کردن Automation Deck Updated' }).click()
    await expect(page.getByRole('heading', { name: 'Automation Deck Updated', exact: true })).toBeVisible()
    await expect(page.getByText('Question edited', { exact: true })).toBeVisible()

    const editedRow = page.locator('tbody tr').filter({ hasText: 'Question edited' })
    page.once('dialog', (dialog) => dialog.accept())
    await editedRow.locator('button[title="حذف"]').click()
    await expect(page.locator('tbody tr').filter({ hasText: 'Question to cascade-delete' })).toBeVisible()

    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: 'حذف مجموعه' }).click()
    await expect(page.getByText('Automation Deck Updated', { exact: true })).toHaveCount(0)

    const stored = await readStoredData<StoredApp>(page)
    expect(stored.cards.some((card) => card.question === 'Question edited' || card.question === 'Question to cascade-delete')).toBe(false)
  })

  test('validates empty and duplicate deck names and empty flashcard fields', async ({ page }) => {
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: /مجموعه جدید/ }).click()
    await page.getByRole('button', { name: 'ذخیره مجموعه' }).click()
    await expect(page.getByText('نام مجموعه نمی‌تواند خالی باشد.')).toBeVisible()

    await page.locator('input[placeholder="مثلاً زبان انگلیسی"]').fill('مبانی برنامه‌نویسی')
    await page.getByRole('button', { name: 'ذخیره مجموعه' }).click()
    await expect(page.getByText('مجموعه‌ای با این نام از قبل وجود دارد.')).toBeVisible()

    await page.locator('input[placeholder="مثلاً زبان انگلیسی"]').fill('Validation Deck')
    await page.getByRole('button', { name: 'ذخیره مجموعه' }).click()
    await expect(page.getByRole('heading', { name: 'Validation Deck', exact: true })).toBeVisible()
    await page.getByRole('button', { name: /افزودن کارت/ }).click()
    await page.getByRole('button', { name: 'ذخیره کارت' }).click()
    await expect(page.getByText('صورت سؤال نمی‌تواند خالی باشد.')).toBeVisible()
  })

  test('applies correct and incorrect Leitner answers and minute-based intervals', async ({ page }) => {
    await createDeck(page, 'Interval Deck')
    await createBasicCard(page, 'First interval question', 'First answer')
    await createBasicCard(page, 'Second interval question', 'Second answer')

    await navigate(page, 'تنظیمات')
    await page.locator('.setting-row select').first().selectOption('minutes')
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()

    await expect(page.getByRole('heading', { name: 'First interval question', exact: true })).toBeVisible()
    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).click()
    await expect(page.getByRole('heading', { name: 'Second interval question', exact: true })).toBeVisible()

    let stored = await readStoredData<StoredApp>(page)
    const firstCard = stored.cards.find((card) => card.question === 'First interval question')
    expect(firstCard?.box).toBe(2)
    expect(firstCard?.dueAt).toBeGreaterThan(Date.now() + 60_000)

    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد نبودم/ }).click()
    await expect(page.getByRole('heading', { name: /آفرین! مرور امروز تمام شد/ })).toBeVisible()

    stored = await readStoredData<StoredApp>(page)
    const secondCard = stored.cards.find((card) => card.question === 'Second interval question')
    expect(secondCard?.box).toBe(1)
    expect(stored.activeSession?.correctCount).toBe(1)
    expect(stored.activeSession?.incorrectCount).toBe(1)
    expect(stored.reviews).toHaveLength(2)

    await navigate(page, 'تاریخچه')
    await expect(page.getByRole('heading', { name: 'تاریخچه مرور' })).toBeVisible()
    await expect(page.locator('.history-total strong')).toHaveText('۲')
  })

  test('preserves a reviewed card box when its question or answer is edited', async ({ page }) => {
    await createDeck(page, 'Edit Status Deck')
    await createBasicCard(page, 'Preserve this question', 'Original answer')
    await navigate(page, 'تنظیمات')
    await page.locator('.setting-row select').first().selectOption('minutes')
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()
    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).click()
    await expect(page.getByRole('heading', { name: /آفرین! مرور امروز تمام شد/ })).toBeVisible()

    await page.getByRole('button', { name: 'بازگشت به خانه' }).click()
    await navigate(page, 'مجموعه‌ها')
    const reviewedRow = page.locator('tbody tr').filter({ hasText: 'Preserve this question' })
    await reviewedRow.locator('button[title="ویرایش"]').click()
    await page.locator('textarea').nth(0).fill('Edited but same card')
    await page.locator('textarea').nth(1).fill('Updated answer')
    await page.getByRole('button', { name: 'ذخیره کارت' }).click()

    const stored = await readStoredData<StoredApp>(page)
    const editedCard = stored.cards.find((card) => card.question === 'Edited but same card')
    expect(editedCard?.box).toBe(2)
    expect(editedCard?.reviewCount).toBe(1)
  })

  test('keeps unanswered cards unchanged when a study session is ended early', async ({ page }) => {
    await createDeck(page, 'Early Exit Deck')
    await createBasicCard(page, 'Unanswered question one', 'Answer one')
    await createBasicCard(page, 'Unanswered question two', 'Answer two')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()

    page.once('dialog', (dialog) => dialog.accept())
    await page.getByRole('button', { name: /خروج از جلسه/ }).click()
    await expect(page.getByRole('heading', { name: /هر روز کمی مرور کن/ })).toBeVisible()

    const stored = await readStoredData<StoredApp>(page)
    expect(stored.activeSession).toBeNull()
    expect(stored.reviews).toHaveLength(0)
    expect(stored.cards.find((card) => card.question === 'Unanswered question one')?.box).toBe(1)
    expect(stored.cards.find((card) => card.question === 'Unanswered question two')?.box).toBe(1)
  })

  test('resumes an unfinished study session after a page reload', async ({ page }) => {
    await createDeck(page, 'Resume Deck')
    await createBasicCard(page, 'Resume question one', 'Answer one')
    await createBasicCard(page, 'Resume question two', 'Answer two')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()

    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).click()
    await expect(page.getByRole('heading', { name: 'Resume question two', exact: true })).toBeVisible()

    await page.reload()
    await expect(page.getByRole('heading', { name: 'Resume question two', exact: true })).toBeVisible()
    const stored = await readStoredData<StoredApp>(page)
    expect(stored.activeSession?.index).toBe(1)
    expect(stored.activeSession?.correctCount).toBe(1)

    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد نبودم/ }).click()
    await expect(page.getByRole('heading', { name: /آفرین! مرور امروز تمام شد/ })).toBeVisible()
  })

  test('records timeout as incorrect and prevents a double click from recording two answers', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-19T08:00:00.000Z') })
    await createDeck(page, 'Timer Deck')
    await createBasicCard(page, 'Timer question one', 'Answer one')
    await createBasicCard(page, 'Timer question two', 'Answer two')

    await navigate(page, 'تنظیمات')
    const timerSwitch = page.locator('.switch')

await timerSwitch.click()

await expect(timerSwitch.locator('input')).toBeChecked()
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()
    await expect(page.locator('.timer-pill')).toBeVisible()

    await page.clock.runFor(10_000)
    await expect(page.locator('.timer-pill')).toHaveClass(/timer-danger/)
    await page.clock.runFor(6_000)
    await expect(page.getByRole('heading', { name: 'Timer question two', exact: true })).toBeVisible()

    let stored = await readStoredData<StoredApp>(page)
    expect(stored.reviews).toHaveLength(1)
    expect(stored.reviews[0]?.timedOut).toBe(true)
    expect(stored.reviews[0]?.known).toBe(false)

    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).evaluate((element) => {
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    })
    await expect(page.getByRole('heading', { name: /آفرین! مرور امروز تمام شد/ })).toBeVisible()
    stored = await readStoredData<StoredApp>(page)
    expect(stored.reviews).toHaveLength(2)
    expect(stored.reviews.filter((review) => review.cardId === stored.cards.find((card) => card.question === 'Timer question two')?.id)).toHaveLength(1)
  })

  test('falls back safely when localStorage contains corrupted data', async ({ page }) => {
    await page.evaluate(() => localStorage.setItem('leitner-box-data-v1', '{ invalid json'))
    await page.reload()
    await expect(page.getByText('مبانی برنامه‌نویسی', { exact: true }).first()).toBeVisible()
    const stored = await readStoredData<StoredApp>(page)
    expect(stored.cards.length).toBeGreaterThan(0)
  })

  test('accepts a valid JSON backup and rejects an invalid one without replacing current data', async ({ page }) => {
    const validBackup = await page.evaluate(() => localStorage.getItem('leitner-box-data-v1'))
    expect(validBackup).not.toBeNull()
    await navigate(page, 'تنظیمات')

    const upload = page.locator('input[type="file"]')
    await upload.setInputFiles({
      name: 'valid-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(validBackup ?? '{}'),
    })
    await expect(page.getByText('اطلاعات با موفقیت وارد شد.')).toBeVisible()
    await navigate(page, 'تنظیمات')

    const beforeInvalidImport = await page.evaluate(() => localStorage.getItem('leitner-box-data-v1'))
    await upload.setInputFiles({
      name: 'invalid-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":999,"decks":[],"cards":[]}'),
    })
    await expect(page.getByText(/ساختار فایل معتبر نیست/)).toBeVisible()
    const afterInvalidImport = await page.evaluate(() => localStorage.getItem('leitner-box-data-v1'))
    expect(afterInvalidImport).toBe(beforeInvalidImport)
  })

  test('downloads a JSON backup that can be parsed as application data', async ({ page }) => {
    await navigate(page, 'تنظیمات')
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: 'دریافت فایل پشتیبان' }).click()
    const download = await downloadPromise
    expect(download.suggestedFilename()).toMatch(/^leitner-backup-.*\.json$/)
    const downloadPath = await download.path()
    expect(downloadPath).not.toBeNull()
    const backupText = await readFile(downloadPath!, 'utf8')
    const parsed = JSON.parse(backupText) as { version?: number; app?: string; exportedAt?: string; decks?: unknown[]; cards?: unknown[] }
    expect(parsed.version).toBe(1)
    expect(parsed.app).toBe('Leitner Box')
    expect(parsed.exportedAt).toBeTruthy()
    expect(parsed.decks?.length).toBeGreaterThan(0)
    expect(parsed.cards?.length).toBeGreaterThan(0)
  })

  test('combines text search with the review-status filter', async ({ page }) => {
    await createDeck(page, 'Filter Deck')
    await createBasicCard(page, 'Needle due question', 'Due answer')
    await createBasicCard(page, 'Needle future question', 'Future answer')

    await navigate(page, 'تنظیمات')
    await page.locator('.setting-row select').first().selectOption('minutes')
    await navigate(page, 'مجموعه‌ها')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()
    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).click()

    await navigate(page, 'همه کارت‌ها')
    await page.getByPlaceholder('جست‌وجو در سؤال یا پاسخ...').fill('Needle')
    await page.getByLabel('فیلتر وضعیت مرور').selectOption('not-due')
    await expect(page.getByText('Needle due question', { exact: true })).toBeVisible()
    await expect(page.getByText('Needle future question', { exact: true })).toHaveCount(0)
  })

  test('creates a Cloze card and checks the written quiz without changing Leitner status', async ({ page }) => {
    await createDeck(page, 'Quiz Deck')
    await page.getByRole('button', { name: /افزودن کارت/ }).click()
    await page.getByRole('button', { name: 'جای خالی (Cloze)' }).click()
    await page.locator('textarea').nth(0).fill('پایتخت ژاپن {{توکیو}} است.')
    await page.getByRole('button', { name: 'ذخیره کارت' }).click()
    await expect(page.getByText('پایتخت ژاپن ________ است.')).toBeVisible()

    const before = await readStoredData<StoredApp>(page)
    const clozeCardBefore = before.cards.find((card) => card.question.includes('{{توکیو}}'))
    expect(clozeCardBefore?.box).toBe(1)

    await page.getByRole('button', { name: 'آزمون نوشتاری' }).click()
    await page.getByPlaceholder('پاسخت را اینجا بنویس...').fill('توکیو')
    await page.getByRole('button', { name: 'ثبت پاسخ' }).click()
    await expect(page.getByText('✓ پاسخ درست است')).toBeVisible()
    await page.getByRole('button', { name: 'مشاهده نتیجه' }).click()
    await expect(page.getByRole('heading', { name: 'آزمون تمام شد.' })).toBeVisible()

    const after = await readStoredData<StoredApp>(page)
    expect(after.cards.find((card) => card.id === clozeCardBefore?.id)?.box).toBe(1)
    expect(after.reviews).toHaveLength(0)
  })

  test('supports Undo and Redo in a normal study session', async ({ page }) => {
    await createDeck(page, 'History Deck')
    await createBasicCard(page, 'Undo question one', 'Answer one')
    await createBasicCard(page, 'Undo question two', 'Answer two')
    await page.getByRole('button', { name: 'تمرین همه کارت‌ها' }).click()

    await page.getByRole('button', { name: /نمایش پاسخ/ }).click()
    await page.getByRole('button', { name: /بلد بودم/ }).click()
    await expect(page.getByRole('heading', { name: 'Undo question two', exact: true })).toBeVisible()

    await page.getByTitle('بازگردانی پاسخ').click()
    await expect(page.getByRole('heading', {
  name: 'Answer one',
  exact: true
})).toBeVisible()
    let stored = await readStoredData<StoredApp>(page)
    expect(stored.cards.find((card) => card.question === 'Undo question one')?.box).toBe(1)
    expect(stored.reviews).toHaveLength(0)

    await page.getByTitle('اعمال دوباره پاسخ').click()
    await expect(page.getByRole('heading', { name: 'Undo question two', exact: true })).toBeVisible()
    stored = await readStoredData<StoredApp>(page)
    expect(stored.cards.find((card) => card.question === 'Undo question one')?.box).toBe(2)
    expect(stored.reviews).toHaveLength(1)
  })

  test('does not overflow horizontally on a mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.locator('.mobile-brand')).toBeVisible()
    const dimensions = await page.evaluate(() => ({
      viewport: document.documentElement.clientWidth,
      document: document.documentElement.scrollWidth,
    }))
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1)
  })
})
