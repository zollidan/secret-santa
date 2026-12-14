import { expect, test } from '@playwright/test'

const BASE = 'http://127.0.0.1:4174'

test('local admin lists all seeded events and confirms deletion against the current name', async ({ page }) => {
  await page.goto(`${BASE}/admin`)
  await page.evaluate(() => window.__mockConvex?.reset())
  await page.goto(`${BASE}/admin`)
  await page.getByLabel('Пароль организатора').fill('mock-admin-password')
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByRole('heading', { name: 'Дружеский обмен' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Все события' }).getByText(/Офисный обмен/)).toBeVisible()
  await page.getByRole('button', { name: 'Удалить событие' }).click()
  const dialog = page.getByRole('dialog')
  const confirmation = dialog.getByLabel('Введи название события для подтверждения')
  await confirmation.fill('Дружеский обмен')
  await dialog.getByRole('button', { name: 'Отмена' }).click()
  await page.getByRole('button', { name: 'Удалить событие' }).click()
  await expect(page.getByRole('dialog').getByLabel('Введи название события для подтверждения')).toHaveValue('')
  await page.getByRole('dialog').getByLabel('Введи название события для подтверждения').fill('Дружеский обмен')
  const openDialog = page.getByRole('dialog')
  await openDialog.getByRole('button', { name: 'Удалить', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Офисный обмен' })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Все события' }).getByText(/Дружеский обмен/)).toHaveCount(0)
})
