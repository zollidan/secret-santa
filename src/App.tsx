import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, usePaginatedQuery, ConvexProvider } from 'convex/react'
import { useReducedMotion } from 'motion/react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { BrowserRouter, Link, useLocation, useNavigate } from 'react-router-dom'
import { Recover, UnavailableScene } from './AccessScenes'
import { AdminGate, AdminLogin, CreateEvent, DashboardHost } from './AdminScenes'
import Onboarding from './Onboarding'
import { Complete, Mission, MissingAssignment, Reveal, Waiting } from './ParticipantScenes'
import { Action, Scene, SceneHeading } from './SceneKit'
import { Ornaments } from './PosterArt'
import Snow from './Snow'
import santa from './assets/postal-santa.svg'
import Wishlist from './Wishlist'
import {
  clearJoinAttempt, clearJoinRequestId, getAdminToken, getJoinAttempt, getJoinRequestId, getParticipantKey, getPendingJoin, removePendingJoin, setAdminToken, setJoinAttempt, setParticipantKey, setPendingJoin, convex,
} from './api'
import { eventStatus } from '../convex/santa'
import './App.css'
import './Scenes.css'

function LoadingScene() {
  return <Scene number="—" title="" tone="mission">
    <div className="utility-layout"><SceneHeading title="Почта в пути…" note="Загружаем данные события." /></div>
  </Scene>
}

function SetupScene() {
  return <Scene number="—" title="" tone="office">
    <div className="utility-layout">
      <SceneHeading
        title="Нужен бэкенд"
        eyebrow="Настройка"
        note="Запусти npx convex dev, скопируй .env.example в .env.local и укажи VITE_CONVEX_URL из вывода Convex."
      />
    </div>
  </Scene>
}

function Landing() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const still = !!useReducedMotion()
  return <Scene number="01" title="" tone="welcome" decoration={<Snow active still={still} />}>
    <div className="landing-layout">
      <div className="welcome-art">
        <div className="year-shadow" aria-hidden="true">2026</div>
        <h1 className="welcome-title">Тайный Санта</h1>
        <Ornaments />
        <div className="santa"><img src={santa} alt="" width="480" height="465" fetchPriority="high" /></div>
      </div>
      <form className="letter-form form-grid landing-form" onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        const value = code.trim()
        if (value) navigate(`/join/${encodeURIComponent(value)}`)
      }}>
        <label htmlFor="invite-code">Код приглашения</label>
        <input id="invite-code" autoComplete="off" autoCapitalize="none" spellCheck={false} required
          value={code} onChange={field => setCode(field.target.value)} placeholder="Например, winter-2026" />
        <Action type="submit">Присоединиться к игре</Action>
        <Link className="minor-action" to="/recover">Я уже участвую — войти по личному коду</Link>
      </form>
    </div>
  </Scene>
}

function JoinArea({ invite, now }: { invite: string; now: number }) {
  const navigate = useNavigate()
  const join = useMutation(api.events.join)
  const recover = useMutation(api.events.recover)
  const [pending, setPending] = useState(() => getPendingJoin(invite))
  const [attempt, setAttempt] = useState(() => getJoinAttempt(invite))
  const requestInFlight = useRef(false)
  const [submittedKey, setSubmittedKey] = useState(pending?.key ?? '')
  const [submittedEvent, setSubmittedEvent] = useState(pending?.eventId ?? '')
  const [checkingPending, setCheckingPending] = useState(!!pending || !!attempt)
  const [queryNow] = useState(Date.now)
  const result = useQuery(api.events.getByInvite, { invite, now: queryNow })
  const knownKey = result?.kind === 'ok' ? getParticipantKey(result.event.id) : ''
  useEffect(() => {
    if (requestInFlight.current || (!pending && !attempt)) return
    let active = true
    const recovery = pending
      ? recover({ key: pending.key, now: Date.now() }).then(found => {
          if (!active) return
          if (found.ok) {
            setParticipantKey(found.eventId, found.key)
            navigate(`/play/${found.eventId}`, { replace: true })
          } else {
            removePendingJoin(invite)
            clearJoinAttempt(invite)
            setPending(null)
            setAttempt(null)
            setCheckingPending(false)
          }
        })
      : (async () => {
          if (!attempt) return
          requestInFlight.current = true
          const retried = await join({
            invite, name: attempt.name, wishes: attempt.wishes,
            now: Date.now(), requestId: attempt.requestId,
          })
          clearJoinAttempt(invite)
          clearJoinRequestId(invite)
          setAttempt(null)
          setCheckingPending(false)
          if (retried.ok) {
            setParticipantKey(retried.eventId, retried.key)
            navigate(`/play/${retried.eventId}`, { replace: true })
          }
        })()
    void recovery.catch(() => { if (!pending || active) setCheckingPending(false) })
    return () => { active = false }
  }, [attempt, invite, join, navigate, pending, recover])
  useEffect(() => {
    if (knownKey && result?.kind === 'ok') navigate(`/play/${result.event.id}`, { replace: true })
  }, [knownKey, navigate, result])
  if (checkingPending || result === undefined) return <LoadingScene />
  if (knownKey) return <LoadingScene />
  if (result.kind === 'unavailable') return <UnavailableScene reason={result.reason} />
  if (result.event.deadline <= now) return <UnavailableScene reason="closed" />
  return <Onboarding event={result.event} onJoin={async (name, wishes) => {
    const requestId = getJoinRequestId(invite)
    requestInFlight.current = true
    const joinAttempt = { requestId, name, wishes }
    setJoinAttempt(invite, joinAttempt)
    setAttempt(joinAttempt)
    let joined: Awaited<ReturnType<typeof join>>
    try {
      joined = await join({ invite, name, wishes, now: Date.now(), requestId })
    } catch {
      requestInFlight.current = false
      return { ok: false, reason: 'server' }
    }
    if (joined.ok) {
      setPendingJoin(invite, result.event.id, joined.key)
      clearJoinAttempt(invite)
      clearJoinRequestId(invite)
      setPending({ eventId: result.event.id, key: joined.key })
      setAttempt(null)
      setSubmittedEvent(result.event.id)
      setSubmittedKey(joined.key)
      return { ok: true, key: joined.key }
    }
    return { ok: false, reason: joined.reason }
  }} onContinue={key => {
    setParticipantKey(submittedEvent, key)
    removePendingJoin(invite)
    navigate(`/play/${submittedEvent}`, { replace: true })
  }} initial={submittedKey ? 3 : 0} initialKey={submittedKey} />
}

function PlayArea({ eventId, edit, now }: { eventId: string; edit: boolean; now: number }) {
  const navigate = useNavigate()
  const key = getParticipantKey(eventId)
  const [presenting, setPresenting] = useState(false)
  const [seen, setSeen] = useState(false)
  const [queryNow] = useState(Date.now)
  const reveal = useMutation(api.events.reveal)
  const setReady = useMutation(api.events.setReady)
  const setNotifications = useMutation(api.events.setNotifications)
  const updateWishes = useMutation(api.events.updateWishes)
  const state = useQuery(api.events.myState, key ? { eventId: eventId as Id<'events'>, key, now: queryNow } : 'skip')

  const previous = useRef(`${eventId}-${edit}`)
  useEffect(() => {
    const token = `${eventId}-${edit}`
    if (previous.current === token) return
    previous.current = token
    document.querySelector<HTMLElement>('.scene-page h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [eventId, edit])

  if (!key) return <KeyRequired />
  if (state === undefined) return <LoadingScene />
  if (state.kind === 'invalid') return <KeyRequired />
  if (state.kind === 'unavailable') return <UnavailableScene reason={state.reason} />

  const { person, recipient } = state
  const event = { ...state.event, status: eventStatus(state.event, now) }
  if (event.status === 'COMPLETED') return <Complete event={event} person={person} participantKey={key} />
  if (edit) return <Scene number="03" title="" tone="letter" back={{ href: `/play/${eventId}`, label: 'Назад' }}>
    <Wishlist mode="edit" wishes={person.wishes} budget={event.budget}
      onChange={wishes => { void updateWishes({ eventId: eventId as Id<'events'>, key, wishes }); return true }}
      onFinish={() => navigate(`/play/${eventId}`)} />
  </Scene>
  if (event.status === 'REGISTRATION' || event.status === 'LOCKED') {
    return <Waiting event={event} person={person} now={now} participantKey={key}
      setNotifications={enabled => { void setNotifications({ eventId: eventId as Id<'events'>, key, enabled }) }} />
  }
  if (!recipient) return <MissingAssignment />
  if (presenting || person.status === 'JOINED' || seen) {
    return <Reveal recipient={recipient}
      onShown={() => { void reveal({ eventId: eventId as Id<'events'>, key }); setSeen(true) }}
      onFinish={() => { setPresenting(false); setSeen(false) }} />
  }
  return <Mission event={event} person={person} recipient={recipient}
    participantKey={key}
    toggleReady={() => { void setReady({ eventId: eventId as Id<'events'>, key }) }}
    replay={() => setPresenting(true)} />
}

function KeyRequired() {
  return <Scene number="11" title="" tone="mission" back={{ href: '/', label: 'К приглашению' }}>
    <div className="utility-layout">
      <SceneHeading title="Нужен личный код" note="Эта страница открывается после регистрации. Если ты уже участвовал, войди по личному коду." />
      <Link className="minor-action" to="/recover">Восстановить доступ</Link>
    </div>
  </Scene>
}

function RecoverArea({ initialKey }: { initialKey: string }) {
  const navigate = useNavigate()
  const recover = useMutation(api.events.recover)
  useEffect(() => {
    if (new URLSearchParams(location.search).has('key')) {
      window.history.replaceState(window.history.state, '', '/recover')
    }
  }, [])
  useEffect(() => {
    if (!initialKey) return
    let active = true
    void recover({ key: initialKey, now: Date.now() }).then(found => {
      if (!active || !found.ok) return
      setParticipantKey(found.eventId, found.key)
      navigate(`/play/${found.eventId}`, { replace: true })
    }).catch(() => undefined)
    return () => { active = false }
  }, [initialKey, navigate, recover])
  return <Recover initialKey={initialKey} recover={async key => {
    try {
      const found = await recover({ key, now: Date.now() })
      if (!found.ok) return found.reason
      setParticipantKey(found.eventId, found.key)
      navigate(`/play/${found.eventId}`, { replace: true })
    } catch { return 'server' }
  }} />
}

function AdminArea({ slug, subpage, now, onReady }: { slug?: string; subpage?: string; now: number; onReady: () => void }) {
  const navigate = useNavigate()
  const [token, setToken] = useState(getAdminToken)
  if (!token) {
    return <AdminLogin onLogin={result => {
      if (result.ok) {
        setAdminToken(result.token)
        setToken(result.token)
        onReady()
      }
    }} />
  }
  return <AdminGate onLogin={setToken}>
    {slug === 'new'
      ? <CreateEvent token={token} onSaved={eventId => navigate(`/admin/events/${eventId}`, { state: { created: true } })} />
      : slug === 'events' && subpage
        ? <DashboardHost token={token} eventId={subpage} now={now} />
        : <AdminIndex token={token} />}
  </AdminGate>
}

function AdminIndex({ token }: { token: string }) {
  const navigate = useNavigate()
  const { results: events, status, loadMore } = usePaginatedQuery(api.admin.listEvents, { token }, { initialNumItems: 25 })
  useEffect(() => {
    if (events === undefined) return
    if (!events.length && status === 'CanLoadMore') {
      loadMore(25)
      return
    }
    if (events.length) navigate(`/admin/events/${events[0].id}`, { replace: true })
    else navigate('/admin/new', { replace: true })
  }, [events, loadMore, navigate, status])
  return <LoadingScene />
}

function PrototypeApp() {
  const [now, setNow] = useState(Date.now)
  const [, setVersion] = useState(0)
  const route = useLocation()

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const previousPath = useRef(route.pathname)
  useEffect(() => {
    if (previousPath.current === route.pathname) return
    previousPath.current = route.pathname
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('.scene-page h1')?.focus({ preventScroll: true })
  }, [route.pathname])

  const [area, slug, subpage, extra] = route.pathname.split('/').filter(Boolean)
  const query = new URLSearchParams(route.search)
  const invalidPath = extra || (area === 'join' && (!slug || subpage))
    || (area === 'play' && (!slug || (subpage && subpage !== 'wishes')))
    || (area === 'admin' && slug && !(slug === 'new' && !subpage) && !(slug === 'events' && subpage))
    || (area === 'recover' && slug)
    || (area && !['join', 'play', 'admin', 'recover'].includes(area))

  let content
  if (invalidPath) {
    content = <UnavailableScene reason="invalid" />
  } else if (area === 'admin') {
    content = <AdminArea slug={slug} subpage={subpage} now={now} onReady={() => setVersion(value => value + 1)} />
  } else if (area === 'recover') {
    content = <RecoverArea initialKey={query.get('key') ?? ''} />
  } else if (area === 'play') {
    content = <PlayArea key={slug} eventId={slug!} edit={subpage === 'wishes'} now={now} />
  } else if (area === 'join') {
    content = <JoinArea key={slug} invite={slug!} now={now} />
  } else {
    content = <Landing />
  }

  return <div className="santa-app">{content}</div>
}

export default function App() {
  return <BrowserRouter>
    {convex
      ? <ConvexProvider client={convex}><PrototypeApp /></ConvexProvider>
      : <SetupScene />}
  </BrowserRouter>
}
