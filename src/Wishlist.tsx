import { ExternalLink, Gift, Pencil, Trash2 } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { type Wish } from '../convex/santa'
import { linkLabel, safeUrl, textFromWishes, wishesFromText } from './wishText'
import { Action, SceneHeading } from './SceneKit'

type Mode = 'join' | 'edit'

export function WishList({ wishes, edit, remove }: { wishes: Wish[]; edit?: (wish: Wish) => void; remove?: (id: string) => void }) {
  const reduced = useReducedMotion()
  return <ul className="wish-list">
    <AnimatePresence initial={false}>
      {!wishes.length && <motion.li className="wish-empty-row" key="empty" layout={reduced ? false : 'position'}
        initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} exit={reduced ? undefined : { opacity: 0 }} transition={{ duration: .18 }}>
        <p className="wish-empty"><Gift size={27} aria-hidden="true" />{edit ? 'Пока ни одного желания. Можно оставить список пустым.' : 'У получателя нет пожеланий. Можно выбрать сюрприз самостоятельно.'}</p>
      </motion.li>}
      {wishes.map(wish => <motion.li key={wish.id} layout={reduced ? false : 'position'}
        initial={reduced ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        exit={reduced ? undefined : { opacity: 0, y: -8 }} transition={{ duration: .22 }}>
        <div className="wish-image">{wish.image ? <img src={wish.image} alt="" /> : <Gift size={27} aria-hidden="true" />}</div>
        <div className="wish-text">
          <h3>{wish.name || linkLabel(wish.url)}</h3>
          {wish.description && <p>{wish.description}</p>}
          {safeUrl(wish.url) && <a className="product-link" href={safeUrl(wish.url)} target="_blank" rel="noopener noreferrer">Открыть товар <ExternalLink size={15} aria-hidden="true" /></a>}
        </div>
        {edit && remove && <div className="wish-actions">
          <button type="button" className="minor-action" aria-label={`Изменить: ${wish.name || linkLabel(wish.url)}`} onClick={() => edit(wish)}><Pencil size={17} /></button>
          <button type="button" className="minor-action" aria-label={`Удалить: ${wish.name || linkLabel(wish.url)}`} onClick={() => remove(wish.id)}><Trash2 size={17} /></button>
        </div>}
      </motion.li>)}
    </AnimatePresence>
  </ul>
}

/**
 * Простой редактор вишлиста: два многострочных поля — желания и ссылки.
 * Оба необязательны; регистрация завершается даже при пустых полях.
 */
export default function Wishlist({ wishes, onChange, onFinish, mode, budget, scrollRef }: {
  wishes: Wish[]; onChange: (value: Wish[]) => boolean | void; onFinish: (value: Wish[]) => void | Promise<void>
  mode: Mode; budget?: number; scrollRef?: React.RefObject<HTMLHeadingElement | null>
}) {
  const [wishesText, setWishesText] = useState(textFromWishes(wishes, 'name'))
  const [linksText, setLinksText] = useState(textFromWishes(wishes, 'url'))
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const linksRef = useRef<HTMLTextAreaElement>(null)
  const formId = useId()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const invalid = linksText.split('\n').map(line => line.trim()).filter(Boolean).find(line => !safeUrl(line))
    if (invalid) {
      setError('Ссылка должна начинаться с https:// или http://.')
      linksRef.current?.focus()
      return
    }
    setError('')
    const next = wishesFromText(wishesText, linksText, wishes)
    if (onChange(next) === false) return
    setPending(true)
    try {
      await onFinish(next)
    } finally {
      setPending(false)
    }
  }

  return <div className="wishlist-layout">
    <div className="wish-heading" ref={scrollRef ? node => { scrollRef.current = node?.querySelector('h1') ?? null } : undefined}>
      <SceneHeading title={mode === 'join' ? 'Вишлист и ссылки на товар' : 'Твои желания'} />
    </div>
    <form className="letter-form form-grid" onSubmit={submit} noValidate>
      <label htmlFor={`${formId}-wishes`}>Список желаний <small>необязательно</small></label>
      <textarea id={`${formId}-wishes`} rows={4} maxLength={2000} value={wishesText}
        onChange={event => setWishesText(event.target.value)}
        placeholder={'Например:\nКружка для какао\nТёплые носки'} />
      <label htmlFor={`${formId}-links`}>Ссылки на товары <small>необязательно</small></label>
      <textarea id={`${formId}-links`} ref={linksRef} rows={3} maxLength={2000} value={linksText}
        onChange={event => { setLinksText(event.target.value); setError('') }}
        placeholder={'https://… — по одной ссылке на строку'} aria-invalid={Boolean(error)} aria-describedby={error ? `${formId}-error` : undefined} />
      {error && <p className="form-error" role="alert" id={`${formId}-error`}>{error}</p>}
      {typeof budget === 'number' && budget > 0 && (
        <p className="budget-note">
          Примерная сумма подарка: <span className="amount">{new Intl.NumberFormat('ru-RU').format(Math.round(budget / 2))}–{new Intl.NumberFormat('ru-RU').format(budget)} ₽</span>
        </p>
      )}
      <div className="action-row">
        <Action type="submit" disabled={pending}>
          {pending ? (mode === 'join' ? 'Регистрация…' : 'Сохраняем…') : (mode === 'join' ? 'Завершить регистрацию' : 'Готово')}
        </Action>
      </div>
    </form>
  </div>
}