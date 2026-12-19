import { expect, type Page } from '@playwright/test'

export async function openFreshApp(page: Page): Promise<void> {
  // Playwright gives each test an isolated browser context, so storage starts empty.
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /هر روز کمی مرور کن/ })).toBeVisible()
}
export async function navigate(page: Page, label: string): Promise<void> {
  const navigation = page.getByRole('navigation', { name: 'منوی اصلی' })

  const button = navigation.getByRole('button', {
    name: label,
    exact: false,
  })

  await expect(button).toBeVisible()
  await button.click()
}

export async function createDeck(page: Page, name: string): Promise<void> {
  await navigate(page, 'مجموعه‌ها')
  await page.getByRole('button', { name: /مجموعه جدید/ }).click()
  await page.locator('input[placeholder="مثلاً زبان انگلیسی"]').fill(name)
  await page.getByRole('button', { name: 'ذخیره مجموعه' }).click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

export async function createBasicCard(page: Page, question: string, answer: string): Promise<void> {
  await page.getByRole('button', { name: /افزودن کارت/ }).click()
  await page.locator('textarea').nth(0).fill(question)
  await page.locator('textarea').nth(1).fill(answer)
  await page.getByRole('button', { name: 'ذخیره کارت' }).click()
  await expect(page.getByText(question, { exact: true })).toBeVisible()
}

export async function readStoredData<T>(page: Page): Promise<T> {
  return page.evaluate(() => {
    const value = localStorage.getItem('leitner-box-data-v1')
    if (!value) throw new Error('LocalStorage has no Leitner data')
    return JSON.parse(value) as T
  })
}
