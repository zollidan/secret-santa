/**
 * Аудит поведения: переходы между сценами, prefers-reduced-motion,
 * переполнение контейнеров, фокус и прокрутка. Скриншоты в docs/screenshots/audit.
 */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'

const outDir = 'docs/screenshots/audit'
mkdirSync(outDir, { recursive: true })
const base = 'http://127.0.0.1:5173/join/winter-2026'

const browser = await chromium.launch()

// 1. Кадр середины перехода между сценами 1 → 2.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.welcome-poster')
  await page.addStyleTag({ content: 'devframes-dock-embedded { display: none !important; }' })
  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await page.waitForTimeout(280)
  await page.screenshot({ path: `${outDir}/transition-1to2.png` })
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${outDir}/transition-1to2-done.png` })
  await page.close()
}

// 2. prefers-reduced-motion: переход без анимации.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.welcome-poster')
  await page.addStyleTag({ content: 'devframes-dock-embedded { display: none !important; }' })
  await page.screenshot({ path: `${outDir}/reduced-welcome.png` })
  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await page.waitForTimeout(120)
  await page.screenshot({ path: `${outDir}/reduced-name-immediate.png` })
  await context.close()
}

// 3. Переполнение и прокрутка на всех вьюпортах.
for (const [w, h] of [[360, 800], [375, 667], [390, 844], [430, 932], [1440, 900]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.welcome-poster')
  await page.addStyleTag({ content: 'devframes-dock-embedded { display: none !important; }' })
  const report = []
  const check = async () => {
    report.push(await page.evaluate(() => {
      const scenes = [...document.querySelectorAll('.scene')]
      return {
        docOverflowX: document.documentElement.scrollWidth > window.innerWidth,
        scenesOverflowX: scenes.map(s => s.scrollWidth > s.clientWidth + 1),
        scenesScrollY: scenes.map(s => ({ scroll: s.scrollHeight > s.clientHeight + 1, h: s.clientHeight })),
      }
    }))
  }
  await check('welcome')
  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await page.waitForTimeout(800)
  await check('name')
  await page.locator('#participant-name').fill('Саша')
  await page.getByRole('button', { name: /Подтвердить имя/ }).click()
  await page.waitForTimeout(800)
  await check('wishlist')
  console.log(`${w}x${h}`, JSON.stringify(report))
  await page.close()
}

// 4. Фокус-стили: поле имени в фокусе и клавиатура не открывается на заголовке.
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.welcome-poster')
  await page.addStyleTag({ content: 'devframes-dock-embedded { display: none !important; }' })
  await page.getByRole('button', { name: /Стать Сантой/ }).click()
  await page.waitForTimeout(800)
  await page.locator('#participant-name').focus()
  await page.screenshot({ path: `${outDir}/focus-name-input.png` })
  await page.close()
}

await browser.close()
console.log('audit done')