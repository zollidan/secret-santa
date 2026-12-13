/**
 * Скриншоты трёх экранов регистрации для визуального аудита.
 * Запуск: bun scripts/screenshots.mjs <phase> [viewportWidth x viewportHeight ...]
 * phase: before | after — папка docs/screenshots/<phase>.
 */
import { chromium, webkit } from 'playwright'
import { mkdirSync } from 'node:fs'

const phase = process.argv[2] ?? 'before'
const viewports = (process.argv.slice(3).filter(a => !a.startsWith('--')).length
  ? process.argv.slice(3).filter(a => !a.startsWith('--'))
  : ['390x844']
).map(v => v.split('x').map(Number))

const outDir = `docs/screenshots/${phase}`
mkdirSync(outDir, { recursive: true })
const base = 'http://127.0.0.1:5173/join/winter-2026'

async function capture(browserName, width, height) {
  const browser = await (browserName === 'webkit' ? webkit : chromium).launch()
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))

  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => window.__mockConvex?.reset())
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  // Скрываем devtools-док (только dev-оверлей, не часть приложения).
  await page.addStyleTag({ content: 'devframes-dock-embedded { display: none !important; }' })
  await page.waitForSelector('.welcome-poster', { timeout: 15000 })
  await page.waitForTimeout(900)
  const tag = `${browserName}-${width}x${height}`
  await page.screenshot({ path: `${outDir}/01-welcome-${tag}.png` })

  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${outDir}/02-name-${tag}.png` })

  await page.locator('#participant-name').fill('Саша')
  await page.getByRole('button', { name: /Подтвердить имя/ }).click()
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${outDir}/03-wishlist-${tag}.png`, fullPage: true })

  await browser.close()
  if (errors.length) console.error(`[${tag}] page errors:`, errors)
  console.log(`captured ${tag}`)
}

for (const [w, h] of viewports) await capture('chromium', w, h)
if (process.argv.includes('--webkit')) {
  for (const [w, h] of viewports.filter(([w]) => w <= 430)) await capture('webkit', w, h)
}