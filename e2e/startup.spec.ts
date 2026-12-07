import { expect, test } from '@playwright/test'

test('production build shows setup without a backend', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  await page.goto('http://127.0.0.1:4173/admin')
  await expect(page.getByRole('heading', { name: 'Нужен бэкенд' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Secret\s*Santa/i })).toHaveAttribute('href', '/')
  expect(errors).toEqual([])
})

test('configured app renders landing, admin login, and invalid routes', async ({ page }) => {
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  for (const [path, heading] of [
    ['/', 'Тайный Санта'],
    ['/admin', 'Вход для организатора'],
    ['/invalid-route', 'Ссылка не найдена'],
  ]) {
    await page.goto(`http://127.0.0.1:4174${path}`)
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
  }
  expect(errors).toEqual([])
})
