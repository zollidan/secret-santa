import { ArrowDown, ArrowLeft, ArrowRight, CalendarDays, Gift, Snowflake } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import santa from './assets/postal-santa.svg'
import { Ornaments, PostalMark } from './PosterArt'
import Snow from './Snow'
import { dateLabel, money, type PublicEventInfo, type Unavailable, type Wish } from '../convex/santa'
import Wishlist from './Wishlist'

const slide = { duration: 0.62, ease: [0.76, 0, 0.24, 1] as const }

export type JoinOutcome = { ok: true } | { ok: false; reason: Unavailable }

const joinMessages: Record<Unavailable, string> = {
  invalid: 'Приглашение не найдено. Проверь код целиком.',
  closed: 'Регистрация уже закрыта. Если ты в игре — восстанови доступ.',
  deleted: 'Событие больше недоступно. Уточни у организатора, есть ли новое приглашение.',
  full: 'Все места заняты. Организатор может увеличить лимит.',
}

export default function Onboarding({ event, onJoin, initial = 0 }: {
  event: PublicEventInfo; onJoin: (name: string, wishes: Wish[]) => Promise<JoinOutcome>; initial?: number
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
  const heading = useRef<HTMLHeadingElement>(null)
  const start = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const wishHeading = useRef<HTMLHeadingElement>(null)
  const focusPending = useRef(false)
  const still = reduced || paused

  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(preference.matches)
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [])

  function focusScene() {
    if (!focusPending.current) return
    focusPending.current = false
    const target = [start.current, heading.current, wishHeading.current][step]
    target?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!still || !focusPending.current) return
    const target = [start.current, heading.current, wishHeading.current][step]
    target?.focus({ preventScroll: true })
    focusPending.current = false
  }, [step, still])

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
              <span className="edition">Зима 2026</span>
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
              <h1 id="welcome-title">
                <span className="sr-only">Тайный Санта</span>
                <svg className="title-arch" viewBox="0 0 1000 355" aria-hidden="true">
                  <path id="title-curve" d="M 28,333 Q 500,-66 972,333" fill="none" />
                  <text><textPath href="#title-curve" startOffset="50%" textAnchor="middle" textLength="920" lengthAdjust="spacingAndGlyphs">ТАЙНЫЙ САНТА</textPath></text>
                </svg>
              </h1>
              <Ornaments />
              <div className="santa"><img src={santa} alt="" width="480" height="465" fetchPriority="high" /></div>
            </div>

            <div className="invitation">
              <p>Один подарок. Один секрет.<br className="mobile-break" /> Тебе выпадет имя, а своё держи в тайне.</p>
              <button className="action action-cranberry" type="button" ref={start} onClick={() => goTo(1)}>
                Стать Сантой <ArrowDown size={20} aria-hidden="true" />
              </button>
            </div>
          </div>

          <footer className="poster-footer">
            <dl className="event-details">
              <div><Gift size={18} aria-hidden="true" /><dt>Бюджет</dt><dd>до {money(event.budget)}</dd></div>
              <div><CalendarDays size={18} aria-hidden="true" /><dt>Обмен</dt><dd>{dateLabel(event.exchange)}</dd></div>
            </dl>
            <nav className="welcome-links" aria-label="Другие способы входа"><Link to="/recover">Восстановить доступ</Link></nav>
            <span className="scene-number" aria-label="Сцена 1 из 3"><strong>01</strong><span />03</span>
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
            <span className="edition">Зима 2026</span>
          </header>

          <div className="name-center">
            <div className="name-copy">
              <h2 id="name-title" ref={heading} tabIndex={-1}>Как тебя<br />зовут?</h2>
              <p id="name-hint">Так тебя узнает человек, который будет готовить тебе подарок.</p>
            </div>
            <form className="name-tag" onSubmit={submitName} noValidate>
              <span className="tag-top" aria-hidden="true"><PostalMark /><span>2026</span></span>
              <label htmlFor="participant-name">Имя или никнейм</label>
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
              {error && <p className="name-error" id="name-error">Введи имя или никнейм.</p>}
              <button className="action action-ink" type="submit">
                Подтвердить имя <ArrowRight size={20} aria-hidden="true" />
              </button>
              <p className="confirmation" aria-hidden="true" />
            </form>
          </div>

          <footer className="poster-footer name-footer">
            <span>Тайный Санта</span>
            <span className="scene-number" aria-label="Сцена 2 из 3"><strong>02</strong><span />03</span>
          </footer>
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
            <span className="edition">Зима 2026</span>
          </header>
          <div className="scene-body"><Wishlist wishes={wishes} onChange={setWishes} onBack={() => goTo(1)} onFinish={finishWishes} mode="join" scrollRef={wishHeading} /></div>
          {joinError && <p className="form-error" role="alert">{joinError}</p>}
          <footer className="poster-footer"><span>Тайный Санта</span><span className="scene-number" aria-label="Сцена 3 из 3"><strong>03</strong><span />03</span></footer>
        </div>
      </motion.section>
    </main>
  )
}
