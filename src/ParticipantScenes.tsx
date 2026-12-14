import { Bell, Check, Download, Gift, RotateCcw, Snowflake } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Component, lazy, Suspense, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CelebrationPrint, Ornaments, PostalMark } from './PosterArt'
import { Action, CopyField, Scene, SceneHeading } from './SceneKit'
import Snow from './Snow'
import { countdown, dateLabel, eventStatus, money, type PublicEventInfo, type Wish } from '../convex/santa'
import type { MyStatePerson } from './api'
import { WishList } from './Wishlist'

type Recipient = { name: string; wishes: Wish[] }

const GiftCanvas = lazy(() => import('./RevealGift'))

export function Waiting({ event, person, now, participantKey, setNotifications }: {
  event: PublicEventInfo; person: MyStatePerson; now: number; participantKey: string; setNotifications: (enabled: boolean) => void
}) {
  const open = eventStatus(event, now) === 'REGISTRATION'
  const reduced = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const still = !!reduced || paused
  const values = countdown(event.deadline, now)
  const labels = ['дни', 'часы', 'минуты', 'секунды']
  return <Scene number="04" title="" tone="frost" decoration={<>
    <div className="waiting-aurora" data-still={still} aria-hidden="true" />
    <Snow active still={still} />
  </>}>
    <div className="waiting-poster" data-still={still}>
      <div className="waiting-top">
        <SceneHeading title={`${person.name}, ты в игре!`} eyebrow="Письмо принято" note="Регистрация подтверждена. Имя получателя появится здесь после жеребьёвки." />
        {!reduced && <button className="motion-toggle" type="button" aria-label="Пауза анимации" aria-pressed={paused} onClick={() => setPaused(!paused)}><Snowflake size={20} /></button>}
      </div>
      <div className="waiting-timer">
        <Ornaments />
        <div className="timer-copy">
          <p>{open ? 'До конца регистрации' : 'Регистрация завершена'}</p>
          {open ? <div className="countdown" aria-label={`${values.map((value, i) => `${labels[i]}: ${value}`).join(', ')}`}>
            {values.map((value, i) => <div key={labels[i]}>
              <motion.strong key={value} initial={still ? false : { opacity: .65, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .22 }}>{String(value).padStart(2, '0')}</motion.strong>
              <span>{labels[i]}</span>
            </div>)}
          </div> : <h2 className="waiting-locked">Ждём жеребьёвку</h2>}
        </div>
      </div>
      <div className="waiting-footer">
        <div>
          <h2 className="section-rule">{event.name}</h2>
          <p>{event.rules}</p>
          <dl className="facts"><div><dt>Участники</dt><dd>{event.peopleCount} из {event.capacity}</dd></div><div><dt>Бюджет</dt><dd>{money(event.budget)}</dd></div><div><dt>Обмен</dt><dd>{dateLabel(event.exchange)}</dd></div></dl>
        </div>
        <div>
          <details className="personal-code-details"><summary>Мой личный код</summary><CopyField value={participantKey} label="Твой личный код" />
            <p className="fine-print">Чтобы вернуться с другого устройства, открой вход участника и введи этот код.</p></details>
          <div className="action-row">
            <Link to={`/play/${event.id}/wishes`} className="minor-action">Изменить желания</Link>
            <button type="button" className="minor-action" aria-pressed={person.notifications} onClick={() => setNotifications(!person.notifications)}><Bell size={17} />{person.notifications ? 'Напоминания включены' : 'Включить напоминания'}</button>
          </div>
          <p className="fine-print">Напоминания не отправляются — это просто метка в твоём списке.</p>
        </div>
      </div>
    </div>
  </Scene>
}

class GraphicsFallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? null : this.props.children }
}

function IllustratedGift({ opening }: { opening: boolean }) {
  return <svg viewBox="0 0 360 330" className="illustrated-gift" aria-hidden="true">
    <defs>
      <linearGradient id="gift-face" x2="1" y2="1"><stop stopColor="#dfadfb" /><stop offset="1" stopColor="#7441aa" /></linearGradient>
      <linearGradient id="gift-ribbon" x2="0" y2="1"><stop stopColor="#f8f9ce" /><stop offset="1" stopColor="#a1c553" /></linearGradient>
    </defs>
    <path d="M66 144 182 181 293 132 285 257 180 309 72 265Z" fill="url(#gift-face)" />
    <path d="M182 181 293 132 285 257 180 309Z" fill="#573987" />
    <path d="m122 161 21 7 0 124-21-9zm121-7 17-8-4 125-17 8z" fill="url(#gift-ribbon)" />
    <motion.g initial={false} animate={opening ? { x: 27, y: -79, rotate: 17 } : { x: 0, y: 0, rotate: 0 }} transition={{ duration: .83, ease: [.22, 1, .32, 1] }}>
      <path d="m59 134 114-50 128 35-118 58z" fill="#cc9df2" stroke="#f3cfff" strokeWidth="2" />
      <path d="m59 134 124 43 118-58-1 26-117 56-123-45z" fill="url(#gift-face)" />
      <path d="m110 111 22-10 124 38-1 28-19 9 1-28zM229 99l22 6-109 52v30l-21-7v-29z" fill="url(#gift-ribbon)" />
      <path d="M179 123c-48-12-79-39-56-56 24-17 52 21 56 56 9-35 33-73 56-56 22 17-13 47-56 56Z" fill="none" stroke="#c5e17c" strokeWidth="11" />
      <path d="M178 117c-46-13-72-35-55-50 24-17 52 21 56 56 9-35 33-73 56-56 17 13-13 42-57 50Z" fill="none" stroke="#f6ffc8" strokeWidth="5" />
    </motion.g>
  </svg>
}

export function Reveal({ recipient, onShown, onFinish }: {
  recipient: Recipient; onShown: () => void; onFinish: () => void
}) {
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<'idle' | 'opening' | 'shown'>('idle')
  const [graphics, setGraphics] = useState(false)
  const heading = useRef<HTMLDivElement>(null)
  const issued = useRef(false)
  const onShownRef = useRef(onShown)
  useEffect(() => { onShownRef.current = onShown }, [onShown])
  function show() {
    if (issued.current) return
    issued.current = true
    setPhase('shown')
    onShownRef.current()
  }
  useEffect(() => {
    if (phase !== 'opening') return
    const id = window.setTimeout(show, 1540)
    return () => window.clearTimeout(id)
  }, [phase])
  useEffect(() => { if (phase === 'shown') heading.current?.focus({ preventScroll: true }) }, [phase])
  return <Scene number="05" title="" tone="reveal">
    <div className="reveal-stage" data-phase={phase}>
      <div className="reveal-copy">
        <SceneHeading title={phase === 'shown' ? 'Подарок для…' : 'Кому подарок?'} eyebrow="Жеребьёвка состоялась" />
        {phase === 'idle' && <p>Открой коробку, чтобы узнать имя.</p>}
      </div>
      <div className="gift-stage">
        <span className="gift-orbit" aria-hidden="true" />
        <div className="gift-fallback" data-graphics={graphics}><IllustratedGift opening={phase !== 'idle' && !reduced} /></div>
        {!reduced && <div className="gift-surface" aria-hidden="true"><GraphicsFallback><Suspense fallback={null}>
          <GiftCanvas opening={phase !== 'idle'} ready={() => setGraphics(true)} />
        </Suspense></GraphicsFallback></div>}
        {phase !== 'idle' && !reduced && <div className="reveal-sparks" aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <i key={i} style={{ rotate: `${i * 30}deg`, animationDelay: `${.51 + i % 3 * .04}s` }}>✦</i>)}</div>}
        {phase === 'idle' && <button className="gift-hit" type="button" aria-label="Открыть коробку" onClick={() => reduced ? show() : setPhase('opening')} />}
        {phase === 'idle' && <p className="gift-hint" aria-hidden="true">нажми на коробку</p>}
      </div>
      {phase === 'shown' ? <div className="reveal-result" tabIndex={-1} ref={heading} aria-label={`Получатель: ${recipient.name}`}>
        <motion.p initial={reduced ? false : { opacity: 0, y: 25, scale: .88 }} animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: .55, ease: [.2, .8, .25, 1] }}>{recipient.name}</motion.p>
        <Action onClick={onFinish}>Открыть карточку</Action>
      </div> : <div className="reveal-tools">
        <Action disabled={phase === 'opening'} onClick={() => reduced ? show() : setPhase('opening')}>Открыть подарок</Action>
        <button type="button" className="minor-action" onClick={show}>Пропустить анимацию</button>
      </div>}
    </div>
  </Scene>
}

function RecipientCard({ recipient, event }: { recipient: Recipient; event: PublicEventInfo }) {
  const reduced = useReducedMotion()
  function point(event: PointerEvent<HTMLElement>) {
    if (reduced) return
    const rect = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - rect.x) / rect.width
    const y = (event.clientY - rect.y) / rect.height
    const style = event.currentTarget.style
    style.setProperty('--beam-x', `${x * 100}%`)
    style.setProperty('--beam-y', `${y * 100}%`)
  }
  return <article className="recipient-card" onPointerMove={point} onPointerDown={point} onPointerLeave={event => {
    event.currentTarget.style.removeProperty('--beam-x')
    event.currentTarget.style.removeProperty('--beam-y')
  }}>
    <div className="recipient-stamp"><PostalMark /><span>Именная бирка</span></div>
    <p>Твой получатель</p>
    <h2>{recipient.name}</h2>
    <dl className="facts"><div><dt>Бюджет</dt><dd>{money(event.budget)}</dd></div><div><dt>Обмен</dt><dd>{dateLabel(event.exchange)}</dd></div></dl>
  </article>
}

export function Mission({ event, person, recipient, participantKey, toggleReady, replay }: {
  event: PublicEventInfo; person: MyStatePerson; recipient: Recipient; participantKey: string; toggleReady: () => void; replay: () => void
}) {
  const ready = person.status === 'GIFT_READY'
  return <Scene number="06" title="" tone="mission">
    <div className="mission-layout">
      <div className="mission-lead">
        <SceneHeading title="Твоя миссия" eyebrow="Секрет доверен тебе" note="Выбери подарок и не раскрывай себя до обмена." />
        <RecipientCard recipient={recipient} event={event} />
        <details className="personal-code-details"><summary>Мой личный код</summary><CopyField value={participantKey} label="Твой личный код" />
          <p className="fine-print">На другом устройстве зайди по личному коду, чтобы открыть свою игру.</p></details>
        <div className="action-row mission-status">
          {ready ? <><p className="ready-stamp" role="status"><Check size={19} /> Подарок готов</p><button className="minor-action" type="button" onClick={toggleReady}><RotateCcw size={16} /> Отменить отметку</button></>
            : <Action onClick={toggleReady}>Подарок готов</Action>}
        </div>
      </div>
      <div className="mission-wishes">
        <h2 className="section-rule">Желания получателя <span>{recipient.wishes.length}</span></h2>
        <WishList wishes={recipient.wishes} />
        <div className="action-row">
          <Link className="minor-action" to={`/play/${event.id}/wishes`}>Изменить свои желания</Link>
          <button type="button" className="minor-action" onClick={replay}>Повторить раскрытие</button>
        </div>
      </div>
    </div>
  </Scene>
}

function downloadCard(name: string, event: PublicEventInfo) {
  const canvas = document.createElement('canvas')
  canvas.width = 1080; canvas.height = 1350
  const ctx = canvas.getContext('2d')
  if (!ctx) return false
  const gradient = ctx.createLinearGradient(0, 0, 850, 1350)
  gradient.addColorStop(0, '#9c2040'); gradient.addColorStop(.58, '#692351'); gradient.addColorStop(1, '#201631')
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, 1080, 1350)
  ctx.strokeStyle = '#e7fa9e'; ctx.lineWidth = 3; ctx.strokeRect(45, 45, 990, 1260)
  ctx.save()
  ctx.translate(695, 651); ctx.rotate(.18)
  ctx.strokeStyle = '#f9b4c833'
  for (let radius = 150; radius <= 388; radius += 19) {
    ctx.beginPath(); ctx.ellipse(0, 0, radius, radius * .9, 0, 0, 2 * Math.PI); ctx.stroke()
  }
  ctx.translate(-150, -150); ctx.scale(7.5, 7.5)
  ctx.fillStyle = '#e7fa9e2e'
  ctx.fill(new Path2D('M17 0h6v10h6v7h11v6H29v7h-6v10h-6V30h-6v-7H0v-6h11v-7h6z M5 5h6v6H5zm24 0h6v6h-6zM5 29h6v6H5zm24 0h6v6h-6z'))
  ctx.restore()
  ctx.fillStyle = '#e7fa9e'; ctx.font = 'bold 36px "Manrope Variable", sans-serif'; ctx.fillText('SECRET SANTA   /   2026', 85, 125)
  ctx.textAlign = 'center'
  ctx.font = '850 98px "Unbounded Variable", sans-serif'; ctx.fillText('Миссия', 540, 460, 895); ctx.fillText('выполнена!', 540, 565, 895)
  ctx.fillStyle = '#fff7dc'; ctx.font = 'bold 70px "Manrope Variable", sans-serif'; ctx.fillText(name, 540, 752, 895)
  ctx.font = '34px "Manrope Variable", sans-serif'; ctx.fillText(event.name, 540, 1030, 850)
  ctx.fillText(`Обмен: ${dateLabel(event.exchange, true)}`, 540, 1090, 850)
  const link = document.createElement('a')
  link.download = 'secret-santa-2026.png'
  link.href = canvas.toDataURL('image/png')
  link.click()
  return true
}

export function Complete({ event, person, participantKey }: { event: PublicEventInfo; person: MyStatePerson; participantKey: string }) {
  const reduced = useReducedMotion()
  const [downloadError, setDownloadError] = useState(false)
  useEffect(() => {
    if (reduced) return
    const key = `santa-confetti-${event.id}-${person.id}`
    try { if (localStorage.getItem(key)) return } catch { /* Optional celebration. */ }
    let active = true
    const timer = window.setTimeout(() => {
      void import('canvas-confetti').then(({ default: confetti }) => {
        if (!active) return
        try {
          if (localStorage.getItem(key)) return
          localStorage.setItem(key, '1')
        } catch { /* Optional celebration. */ }
        void confetti({ particleCount: 58, spread: 78, origin: { y: .52 }, colors: ['#e7fa9e', '#d7c6ff', '#fff7dc', '#f0a3b2'], disableForReducedMotion: true })
      }).catch(() => undefined)
    }, 420)
    return () => { active = false; window.clearTimeout(timer) }
  }, [event.id, person.id, reduced])
  return <Scene number="07" title="" tone="celebrate">
    <div className="celebration-stage">
      <div className="celebration-print" aria-hidden="true"><CelebrationPrint /></div>
      <div className="celebration-copy">
        <motion.div initial={reduced ? false : { opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .52 }}>
          <SceneHeading title="Миссия выполнена!" eyebrow="Последняя печать" />
        </motion.div>
        <p className="celebration-name">{person.name}, спасибо!</p>
        <p>«{event.name}» завершилась{event.completedAt ? ` ${dateLabel(event.completedAt)}` : ''}. Спасибо, что стал частью обмена.</p>
        <details className="personal-code-access">
          <summary>Мой личный код</summary>
          <code>{participantKey}</code>
          <p>Сохрани его, чтобы снова открыть итоги обмена на этом или другом устройстве.</p>
        </details>
        <button className="minor-action celebration-download" type="button" onClick={() => setDownloadError(!downloadCard(person.name, event))}><Download size={19} /> Скачать открытку</button>
        {downloadError && <p role="alert">Не удалось создать открытку в этом браузере.</p>}
      </div>
    </div>
  </Scene>
}

export function MissingAssignment() {
  return <Scene number="05" title="Имя пока недоступно" tone="reveal"><p>Не удалось найти получателя. Обратись к организатору.</p><Gift aria-hidden="true" /></Scene>
}
