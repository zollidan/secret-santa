import { expect, test } from '@playwright/test'

const BASE = 'http://127.0.0.1:4174'

/** Чистый мок-бэкенд перед каждым сценарием. */
async function fresh(page: import('@playwright/test').Page) {
  await page.goto(`${BASE}/join/winter-2026`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => window.__mockConvex?.reset())
  await page.goto(`${BASE}/join/winter-2026`, { waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('button', { name: /Стать Сантой/ })).toBeVisible({ timeout: 15000 })
}

async function toNameScreen(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await expect(page.locator('#participant-name')).toBeVisible()
}

async function toWishlist(page: import('@playwright/test').Page, name = 'Саша') {
  await toNameScreen(page)
  await page.locator('#participant-name').fill(name)
  await page.getByRole('button', { name: /Подтвердить имя/ }).click()
  await expect(page.getByRole('button', { name: /Завершить регистрацию/ })).toBeVisible()
}

test('registration completes with both fields empty', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: /ты в игре/ })).toBeVisible({ timeout: 15000 })
})

/** Мок-БД живёт в памяти и пересевается на reload, поэтому в редактор идём SPA-навигацией. */
async function openEditor(page: import('@playwright/test').Page) {
  await page.getByRole('link', { name: /Изменить желания/ }).click()
  await expect(page.getByRole('textbox', { name: /Список желаний/ })).toBeVisible({ timeout: 15000 })
}

test('registration keeps wishlist lines and pre-fills the editor afterwards', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Список желаний/ }).fill('Кружка для какао\nТёплые носки')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: /ты в игре/ })).toBeVisible({ timeout: 15000 })

  await openEditor(page)
  await expect(page.getByRole('textbox', { name: /Список желаний/ })).toHaveValue('Кружка для какао\nТёплые носки')
  await expect(page.getByRole('textbox', { name: /Ссылки на товары/ })).toHaveValue('')
})

test('registration keeps links and pre-fills the editor afterwards', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Ссылки на товары/ }).fill('https://shop.example/item/1\nhttps://shop.example/item/2')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: /ты в игре/ })).toBeVisible({ timeout: 15000 })

  await openEditor(page)
  await expect(page.getByRole('textbox', { name: /Ссылки на товары/ })).toHaveValue('https://shop.example/item/1\nhttps://shop.example/item/2')
})

test('registration accepts both fields together', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Список желаний/ }).fill('Кружка для какао')
  await page.getByRole('textbox', { name: /Ссылки на товары/ }).fill('https://shop.example/item/1')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: /ты в игре/ })).toBeVisible({ timeout: 15000 })
})

test('screens drop decorative numbering, edition badge and budget copy', async ({ page }) => {
  await fresh(page)
  await expect(page.locator('.scene-number')).toHaveCount(0)
  await expect(page.getByText('Зима 2026')).toHaveCount(0)
  await expect(page.locator('.scene.welcome').getByText(/Обмен подарками/)).toHaveCount(0)
  await toNameScreen(page)
  await expect(page.locator('.scene.introduce').getByText(/Обмен подарками/)).toBeVisible()
  await expect(page.locator('.introduce .scene-number')).toHaveCount(0)
  await expect(page.getByLabel('Имя')).toBeVisible()
  await page.locator('#participant-name').fill('Саша')
  await page.getByRole('button', { name: /Подтвердить имя/ }).click()
  await expect(page.getByRole('heading', { name: /Вишлист и ссылки на товар/ })).toBeVisible()
  await expect(page.locator('.letter-scene .scene-number')).toHaveCount(0)
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  await expect(page.getByText(/Примерная сумма подарка/)).toBeVisible()
})

test('back navigation returns to the name screen with the name kept', async ({ page }) => {
  await fresh(page)
  await toWishlist(page, 'Маша')
  await page.getByRole('button', { name: /Назад/ }).click()
  await expect(page.locator('#participant-name')).toHaveValue('Маша')
  await page.getByRole('button', { name: /Назад/ }).click()
  await expect(page.getByRole('button', { name: /Стать Сантой/ })).toBeVisible()
})

test('malformed links are rejected without finishing', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Ссылки на товары/ }).fill('sanya.example/gift')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('alert')).toContainText('https:// или http://')
  await expect(page.getByRole('heading', { name: /ты в игре/ })).toHaveCount(0)
})