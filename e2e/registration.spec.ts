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

async function continueWithSavedCode(page: import('@playwright/test').Page) {
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Твой личный код', { exact: true })).toHaveValue(/[2-9A-HJ-NP-Z]{5}(-[2-9A-HJ-NP-Z]{1,5})+/)
  await page.getByRole('button', { name: 'Я сохранил код, продолжить' }).click()
}

test('registration completes with both fields empty', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await continueWithSavedCode(page)
})

test('success scene lets participant copy the personal code before continuing', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  await page.getByRole('button', { name: 'Скопировать код' }).click()
  await expect(page.getByRole('status')).toContainText('Код скопирован')
  await expect(page.getByText('Никому не передавай этот код')).toBeVisible()
})

test('refresh returns to the saved success scene without submitting registration again', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  const savedCode = await page.getByLabel('Твой личный код', { exact: true }).inputValue()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  await expect(page.getByLabel('Твой личный код', { exact: true })).toHaveValue(savedCode)
})

test('pending registration recovers after invite becomes closed before the response is consumed', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  await page.evaluate(() => {
    const event = window.__mockConvex?.db.events.find(item => item.invite === 'winter-2026')
    if (event) event.status = 'LOCKED'
  })
  await page.reload()
  await expect(page).toHaveURL(/\/play\/event_/)
  await expect(page.getByText('Саша')).toBeVisible()
})

test('idempotently recovers when the server committed registration but the response was lost', async ({ page }) => {
  await fresh(page)
  await page.evaluate(() => window.__mockConvex?.dropNextJoinResponse())
  await toWishlist(page, 'Ира')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await page.waitForFunction(() => window.__mockConvex?.db.participants.some(person => person.name === 'Ира'))
  await expect.poll(() => page.evaluate(() => ({
    attempts: Object.keys(JSON.parse(localStorage.getItem('secret-santa-join-attempts-v1') ?? '{}')).length,
    registrations: window.__mockConvex?.db.participants.filter(person => person.name === 'Ира').length,
  }))).toEqual({ attempts: 1, registrations: 1 })
  await page.reload()
  await expect.poll(() => page.evaluate(() => ({
    events: window.__mockConvex?.db.events.length,
    attempts: Object.keys(JSON.parse(localStorage.getItem('secret-santa-join-attempts-v1') ?? '{}')).length,
    registrations: window.__mockConvex?.db.participants.filter(person => person.name === 'Ира').length,
  }))).toEqual({ events: 2, attempts: 0, registrations: 1 })
  await expect.poll(() => page.evaluate(() =>
    Object.keys(JSON.parse(localStorage.getItem('secret-santa-join-attempts-v1') ?? '{}')).length,
  )).toBe(0)
  await expect(page).toHaveURL(/\/play\/event_/)
  await expect(page.getByText('Ира')).toBeVisible()
})

test('personal code recovers a participant in a separate browser context', async ({ page, browser }) => {
  await fresh(page)
  await toWishlist(page, 'Маша')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  const personalCode = await page.getByLabel('Твой личный код', { exact: true }).inputValue()
  const snapshot = await page.evaluate(() => window.__mockConvex!.snapshot())
  const context = await browser.newContext()
  const otherDevice = await context.newPage()
  try {
    await otherDevice.goto(`${BASE}/`)
    await otherDevice.evaluate(value => window.__mockConvex!.loadSnapshot(value), snapshot)
    await otherDevice.goto(`${BASE}/recover`)
    await otherDevice.getByLabel('Твой личный код').fill(personalCode)
    await otherDevice.getByRole('button', { name: 'Войти в игру' }).click()
    await expect(otherDevice).toHaveURL(/\/play\/event_/)
    await expect(otherDevice.getByText('Маша')).toBeVisible()
  } finally {
    await context.close()
  }
})

test('mobile reduced-motion registration keeps personal-code actions in the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await expect(page.getByRole('heading', { name: 'Ты в игре!' })).toBeVisible({ timeout: 15000 })
  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
  }))
  expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport)
  await expect(page.getByRole('button', { name: 'Скопировать код' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Я сохранил код, продолжить' })).toBeVisible()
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
  await continueWithSavedCode(page)

  await openEditor(page)
  await expect(page.getByRole('textbox', { name: /Список желаний/ })).toHaveValue('Кружка для какао\nТёплые носки')
  await expect(page.getByRole('textbox', { name: /Ссылки на товары/ })).toHaveValue('')
})

test('registration keeps links and pre-fills the editor afterwards', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Ссылки на товары/ }).fill('https://shop.example/item/1\nhttps://shop.example/item/2')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await continueWithSavedCode(page)

  await openEditor(page)
  await expect(page.getByRole('textbox', { name: /Ссылки на товары/ })).toHaveValue('https://shop.example/item/1\nhttps://shop.example/item/2')
})

test('registration accepts both fields together', async ({ page }) => {
  await fresh(page)
  await toWishlist(page)
  await page.getByRole('textbox', { name: /Список желаний/ }).fill('Кружка для какао')
  await page.getByRole('textbox', { name: /Ссылки на товары/ }).fill('https://shop.example/item/1')
  await page.getByRole('button', { name: /Завершить регистрацию/ }).click()
  await continueWithSavedCode(page)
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
