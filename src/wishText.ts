import type { Wish } from '../convex/santa'

/** Ссылка принимается только по HTTP(S) — иначе пустая строка. */
export function safeUrl(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}

/** Имя для строки-ссылки: хост товара, чтобы список получателя читался. */
export function linkLabel(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return 'Ссылка на товар' }
}

const blank = { id: '', name: '', description: '', url: '', image: '' }

/**
 * Собирает Wish[] из двух многострочных полей: строки желаний → wish.name,
 * строки ссылок → wish.url. Совместимо с существующей моделью Convex без миграций.
 */
export function wishesFromText(wishesText: string, linksText: string, previous: Wish[] = []): Wish[] {
  const names = wishesText.split('\n').map(line => line.trim()).filter(Boolean)
  const links = linksText.split('\n').map(line => line.trim()).filter(Boolean)
  const wishes: Wish[] = []
  for (const name of names) {
    const old = previous.find(item => item.name === name)
    wishes.push({ ...blank, id: old?.id || crypto.randomUUID(), name, url: safeUrl(old?.url ?? '') })
  }
  for (const url of links) {
    const clean = safeUrl(url)
    if (!clean) continue
    const old = previous.find(item => item.url === clean)
    wishes.push({ ...blank, id: old?.id || crypto.randomUUID(), name: '', url: clean })
  }
  return wishes
}

export function textFromWishes(wishes: Wish[], field: 'name' | 'url') {
  return wishes.map(wish => wish[field]).filter(Boolean).join('\n')
}