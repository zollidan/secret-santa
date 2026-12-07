import { ExternalLink, Gift, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useId, useRef, useState, type DragEvent, type FormEvent } from 'react'
import type { Wish } from '../convex/santa'
import { Action, SceneHeading } from './SceneKit'

const blank = { id: '', name: '', description: '', url: '', image: '' }
type Mode = 'join' | 'edit'

async function prepareImage(file: File) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 12_000_000) {
    throw new Error('Подойдёт JPG, PNG или WebP до 12 МБ.')
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 420 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Не удалось подготовить изображение.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp', 0.72)
  } finally { URL.revokeObjectURL(url) }
}

function safeUrl(value: string) {
  try {
    const url = new URL(value)
    return ['https:', 'http:'].includes(url.protocol) ? url.href : ''
  } catch { return '' }
}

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
          <h3>{wish.name}</h3>
          {wish.description && <p>{wish.description}</p>}
          {safeUrl(wish.url) && <a className="product-link" href={safeUrl(wish.url)} target="_blank" rel="noopener noreferrer">Открыть товар <ExternalLink size={15} aria-hidden="true" /></a>}
        </div>
        {edit && remove && <div className="wish-actions">
          <button type="button" className="minor-action" aria-label={`Изменить: ${wish.name}`} onClick={() => edit(wish)}><Pencil size={17} /></button>
          <button type="button" className="minor-action" aria-label={`Удалить: ${wish.name}`} onClick={() => remove(wish.id)}><Trash2 size={17} /></button>
        </div>}
      </motion.li>)}
    </AnimatePresence>
  </ul>
}

export default function Wishlist({ wishes, onChange, onFinish, onBack, mode, scrollRef }: {
  wishes: Wish[]; onChange: (value: Wish[]) => boolean | void; onFinish: (value: Wish[]) => void
  onBack: () => void; mode: Mode; scrollRef?: React.RefObject<HTMLHeadingElement | null>
}) {
  const [draft, setDraft] = useState<Wish>(blank)
  const [error, setError] = useState('')
  const [imageError, setImageError] = useState('')
  const [loading, setLoading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const uploadVersion = useRef(0)
  const title = useRef<HTMLInputElement>(null)
  const formId = useId()
  const hasDraft = !!(draft.id || draft.name || draft.description || draft.url || draft.image)

  useEffect(() => () => { uploadVersion.current++ }, [])

  function reset(next = blank) {
    uploadVersion.current++
    setDraft(next)
    setImageError('')
    setError('')
    setLoading(false)
  }

  async function load(file: File | undefined) {
    if (!file) return
    const version = ++uploadVersion.current
    setImageError('')
    setLoading(true)
    try {
      const image = await prepareImage(file)
      if (version === uploadVersion.current) setDraft(current => ({ ...current, image }))
    } catch (error) {
      if (version === uploadVersion.current) setImageError(error instanceof Error ? error.message : 'Не удалось открыть фото.')
    } finally { if (version === uploadVersion.current) setLoading(false) }
  }

  function drop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    void load(event.dataTransfer.files[0])
  }

  function validate(): Wish[] | undefined {
    if (!draft.name.trim()) {
      setError('Введи название подарка.')
      title.current?.focus()
      return
    }
    if (draft.url.trim() && !safeUrl(draft.url.trim())) {
      setError('Укажи ссылку, начинающуюся с https:// или http://.')
      return
    }
    const wish = { ...draft, id: draft.id || crypto.randomUUID(), name: draft.name.trim(), description: draft.description.trim(), url: safeUrl(draft.url.trim()) }
    return draft.id ? wishes.map(item => item.id === draft.id ? wish : item) : [...wishes, wish]
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (loading) return
    const next = validate()
    if (next && onChange(next) !== false) reset()
  }

  function finish() {
    const next = hasDraft ? validate() : wishes
    if (next) onFinish(next)
  }

  return <div className="wishlist-layout">
    <div className="wish-heading" ref={scrollRef ? node => { scrollRef.current = node?.querySelector('h1') ?? null } : undefined}>
      <SceneHeading title={mode === 'join' ? 'Список желаний' : 'Твои желания'} eyebrow="Письмо для Санты" note="Подскажи своему Санте, что тебя порадует. Можно добавить несколько идей или оставить выбор за ним." />
    </div>
    <form className="letter-form form-grid" onSubmit={save} noValidate>
      <h2>{draft.id ? 'Изменить желание' : 'Добавить желание'}</h2>
      <label htmlFor={`${formId}-name`}>Название подарка</label>
      <input id={`${formId}-name`} ref={title} maxLength={100} value={draft.name} onChange={event => { setDraft({ ...draft, name: event.target.value }); setError('') }} placeholder="Например, кружка для какао" required />
      <label htmlFor={`${formId}-description`}>Описание <small>необязательно</small></label>
      <textarea id={`${formId}-description`} rows={2} maxLength={420} value={draft.description} onChange={event => setDraft({ ...draft, description: event.target.value })} placeholder="Цвет, размер или другая подсказка" />
      <label htmlFor={`${formId}-url`}>Ссылка на товар <small>необязательно</small></label>
      <input id={`${formId}-url`} type="url" maxLength={600} value={draft.url} onChange={event => { setDraft({ ...draft, url: event.target.value }); setError('') }} placeholder="https://…" />
      <label className="drop-area" data-dragging={dragging} onDragOver={event => { event.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}>
        <input type="file" className="sr-only" aria-label="Фото подарка" accept="image/png,image/jpeg,image/webp" onChange={event => { void load(event.target.files?.[0]); event.target.value = '' }} />
        <ImagePlus size={21} aria-hidden="true" /> {loading ? 'Готовим фото…' : 'Выбрать или перетащить фото'}
      </label>
      {draft.image && <div className="image-preview"><img src={draft.image} alt="Предпросмотр подарка" /><button className="minor-action" type="button" onClick={() => {
        uploadVersion.current++
        setLoading(false)
        setDraft({ ...draft, image: '' })
      }}>Убрать фото</button></div>}
      {imageError && <p className="form-error" role="alert">{imageError}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="action-row">
        <button className="minor-action filled-minor" type="submit" disabled={loading}><Plus size={18} aria-hidden="true" />{draft.id ? 'Сохранить желание' : 'Добавить в список'}</button>
        {draft.id && <button className="minor-action" type="button" onClick={() => reset()}>Отмена</button>}
      </div>
    </form>
    <div className="wish-side">
      <h2 className="section-rule">В письме <span>{wishes.length}</span></h2>
      <WishList wishes={wishes} edit={wish => { reset(wish); title.current?.focus() }} remove={id => {
        if (onChange(wishes.filter(wish => wish.id !== id)) !== false && draft.id === id) reset()
      }} />
      <div className="action-row wishlist-actions">
        <Action disabled={loading} onClick={finish}>{mode === 'join' ? 'Завершить регистрацию' : 'Готово'}</Action>
        {mode === 'join' && !wishes.length && <button type="button" className="minor-action" onClick={() => onFinish([])}>Пропустить список</button>}
        {mode === 'edit' && <button type="button" className="minor-action" onClick={onBack}>Закрыть редактор</button>}
      </div>
    </div>
  </div>
}
