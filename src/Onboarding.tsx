import { ArrowDown, ArrowLeft, ArrowRight, CalendarDays, Snowflake } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import santa from './assets/postal-santa.svg'
import { Ornaments, PostalMark } from './PosterArt'
import Snow from './Snow'
import { dateLabel, type PublicEventInfo, type Unavailable, type Wish } from '../convex/santa'
import Wishlist from './Wishlist'

const slide = { duration: 0.62, ease: [0.76, 0, 0.24, 1] as const }

export type JoinOutcome = { ok: true; key: string } | { ok: false; reason: Unavailable | 'server' }

const joinMessages: Record<Unavailable | 'server', string> = {
  invalid: 'Приглашение не найдено. Проверь код целиком.',
  closed: 'Регистрация уже закрыта. Если ты в игре — восстанови доступ.',
  deleted: 'Событие больше недоступно. Уточни у организатора, есть ли новое приглашение.',
  full: 'Все места заняты. Организатор может увеличить лимит.',
  server: 'Не удалось получить подтверждение от сервера. Попробуй ещё раз — регистрацию не нужно начинать заново.',
}

export default function Onboarding({ event, onJoin, onContinue, initial = 0, initialKey = '' }: {
  event: PublicEventInfo; onJoin: (name: string, wishes: Wish[]) => Promise<JoinOutcome>; onContinue: (key: string) => void; initial?: number; initialKey?: string
}) {
  const [step, setStep] = useState(initial)
  const introducing = step === 1
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [name, setName] = useState(initial === 2 ? 'Саша' : '')
  const [wishes, setWishes] = useState<Wish[]>([])
  const [error, setError] = useState(false)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [personalKey, setPersonalKey] = useState(initialKey)
  const [copied, setCopied] = useState(false)
  const [copyFallback, setCopyFallback] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const wishHeading = useRef<HTMLHeadingElement>(null)
  const successHeading = useRef<HTMLHeadingElement>(null)
  const personalCodeInput = useRef<HTMLInputElement>(null)
  const focusPending = useRef(false)
  const still = reduced || paused

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (step !== 3 || still) return
    let active = true
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (active) void confetti({ particleCount: 34, spread: 66, origin: { y: .56 }, colors: ['#e7fa9e', '#d7c6ff', '#fff7dc'], disableForReducedMotion: true })
    }).catch(() => undefined)
    return () => { active = false }
  }, [step, still])

  function focusScene() {
    if (!focusPending.current) return
    focusPending.current = false
    const target = [start.current, heading.current, wishHeading.current, successHeading.current][step]
    target?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!still || !focusPending.current) return
    const target = [start.current, heading.current, wishHeading.current, successHeading.current][step]
    target?.focus({ preventScroll: true })
    focusPending.current = false
  }, [step, still])

  useEffect(() => {
    if (step === 3) successHeading.current?.focus({ preventScroll: true })
  }, [step])

  function goTo(next: number) {
    focusPending.current = true
    setStep(next)
  }

  function submitName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()

    if (!trimmed) {
      setError(true)
      nameInput.current?.focus()
      return
    }

    setError(false)
    setName(trimmed)
    goTo(2)
  }

  async function finishWishes(next: Wish[]) {
    if (joining) return
    setJoining(true)
    setJoinError('')
    const result = await onJoin(name, next)
    setJoining(false)
    if (!result.ok) setJoinError(joinMessages[result.reason])
    else { setPersonalKey(result.key); goTo(3) }
  }

  return (
    <main className="experience" data-still={still}>
      <motion.section
        className="scene welcome"
        aria-labelledby="welcome-title"
        aria-hidden={step !== 0}
        inert={step !== 0}
        initial={false}
        animate={{ y: step === 0 ? '0%' : '-100%' }}
        transition={still ? { duration: 0 } : slide}
        onAnimationComplete={() => { if (step === 0) focusScene() }}
      >
        <div className="poster welcome-poster">
          <div className="poster-grain" aria-hidden="true" />
          <Snow still={still} active={step === 0} />
          <header className="poster-header">
            <div className="wordmark"><PostalMark /> <span>Secret<br />Santa</span></div>
            <div className="header-end">
              <button
                type="button"
                className="motion-toggle"
                aria-label="Пауза анимации"
                aria-pressed={paused}
                title="Пауза анимации"
                hidden={reduced}
                onClick={() => setPaused(!paused)}
              >
                <Snowflake size={19} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="welcome-center">
            <div className="welcome-art">
              <div className="year-shadow" aria-hidden="true">2026</div>
              <h1 id="welcome-title" className="welcome-title">Тайный Санта</h1>
              <Ornaments />
              <div className="santa"><img src={santa} alt="" width="480" height="465" fetchPriority="high" /></div>
            </div>

            <div className="invitation">
              <button className="action action-cranberry" type="button" ref={start} onClick={() => goTo(1)}>
                Стать Сантой <ArrowDown size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          <footer className="poster-footer">
            <nav className="welcome-links" aria-label="Другие способы входа"><Link to="/recover">Восстановить доступ</Link></nav>
          </footer>
        </div>
      </motion.section>

      <motion.section
        className="scene introduce"
        aria-labelledby="name-title"
        aria-hidden={!introducing}
        inert={!introducing}
        initial={false}
        animate={{ y: step === 0 ? '100%' : introducing ? '0%' : '-100%' }}
        transition={still ? { duration: 0 } : slide}
        onAnimationComplete={() => { if (introducing) focusScene() }}
      >
        <div className="poster name-poster">
          <div className="poster-grain" aria-hidden="true" />
          <header className="poster-header">
            <button type="button" className="back" onClick={() => goTo(0)}>
              <ArrowLeft size={20} aria-hidden="true" /> Назад
            </button>
          </header>

          <div className="name-center">
            <div className="name-copy">
              <h2 id="name-title" ref={heading} tabIndex={-1}>Как тебя<br />зовут?</h2>
              <div className="name-lines">
                <p id="name-hint">Так тебя узнает человек, который будет готовить тебе подарок.</p>
                <p className="exchange-note"><CalendarDays size={17} aria-hidden="true" /> Обмен подарками — {dateLabel(event.exchange)}</p>
              </div>
            </div>
            <form className="name-tag" onSubmit={submitName} noValidate>
              <label htmlFor="participant-name">Имя</label>
              <input
                id="participant-name"
                ref={nameInput}
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  setError(false)
                }}
                autoComplete="nickname"
                maxLength={60}
                required
                placeholder="Например, Саша"
                aria-invalid={error}
                aria-describedby={error ? 'name-hint name-error' : 'name-hint'}
              />
              {error && <p className="name-error" id="name-error">Введи имя.</p>}
              <button className="action action-ink" type="submit">
                Подтвердить имя <ArrowRight size={20} aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </motion.section>
      <motion.section className="scene letter-scene" layoutScroll aria-label="Список желаний"
        initial={false} inert={step !== 2} aria-hidden={step !== 2}
        animate={{ y: step === 2 ? '0%' : '100%' }} transition={still ? { duration: 0 } : slide}
        onAnimationComplete={() => { if (step === 2) focusScene() }}>
        <div className="poster letter-poster">
          <div className="poster-grain" aria-hidden="true" />
          <header className="poster-header">
            <button type="button" className="back" onClick={() => goTo(1)}><ArrowLeft size={20} aria-hidden="true" /> Назад</button>
          </header>
          <div className="scene-body"><Wishlist wishes={wishes} onChange={setWishes} onFinish={finishWishes} mode="join" budget={event.budget} scrollRef={wishHeading} /></div>
          {joinError && <p className="form-error" role="alert">{joinError}</p>}
        </div>
      </motion.section>
      {step === 3 && <motion.section className="scene letter-scene success-scene" aria-labelledby="join-success-title"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={still ? { duration: 0 } : { duration: 0.45 }}>
        <div className="poster letter-poster success-poster">
          <div className="poster-grain" aria-hidden="true" />
          <div className="success-content">
            <motion.div className="success-envelope" aria-hidden="true" initial={still ? false : { scale: .8, y: 22 }}
              animate={{ scale: 1, y: 0 }} transition={still ? { duration: 0 } : { duration: .6, ease: [.22, 1, .36, 1] }}>
              <motion.span className="envelope-flap" initial={still ? false : { rotateX: 0 }}
                animate={{ rotateX: -165 }} transition={still ? { duration: 0 } : { duration: .55, ease: [.22, 1, .36, 1], delay: .12 }} />
              <motion.span className="envelope-letter" initial={still ? false : { y: 0 }}
                animate={{ y: -30 }} transition={still ? { duration: 0 } : { duration: .48, ease: [.22, 1, .36, 1], delay: .3 }}>✦</motion.span>
            </motion.div>
            <p className="postal-kicker">Личное письмо</p>
            <h1 id="join-success-title" ref={successHeading} tabIndex={-1}>Ты в игре!</h1>
            <p>Санта подготовил для тебя личный код. Сохрани его, чтобы вернуться в игру с любого устройства.</p>
            <motion.div className="personal-code-card" initial={still ? false : { opacity: 0, y: 30, scale: .86 }}
              animate={{ opacity: 1, y: 0, scale: 1 }} transition={still ? { duration: 0 } : { duration: .5, ease: [.22, 1, .36, 1], delay: .45 }}>
              <input ref={personalCodeInput} className="personal-code" aria-label="Твой личный код" readOnly value={personalKey} onFocus={field => field.currentTarget.select()} />
              <button type="button" className="minor-action" onClick={async () => {
                try { await navigator.clipboard.writeText(personalKey); setCopied(true); setCopyFallback(false) }
                catch { personalCodeInput.current?.focus(); personalCodeInput.current?.select(); setCopied(false); setCopyFallback(true) }
              }}>{copied ? 'Код скопирован' : 'Скопировать код'}</button>
              <p role="status" aria-live="polite">{copied ? 'Код скопирован в буфер обмена.' : copyFallback ? 'Код выделен — скопируй его вручную.' : ''}</p>
            </motion.div>
            <p className="fine-print">Никому не передавай этот код. Он открывает доступ к твоей игре.</p>
            <button type="button" className="action action-ink" onClick={() => onContinue(personalKey)}>Я сохранил код, продолжить <ArrowRight size={20} aria-hidden="true" /></button>
          </div>
        </div>
      </motion.section>}
    </main>
  )
}
