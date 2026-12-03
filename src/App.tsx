import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { BrowserRouter, Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { AdminLogin, CreateEvent, Dashboard } from './AdminScenes'
import { Recover, UnavailableScene } from './AccessScenes'
import Onboarding from './Onboarding'
import { Complete, Mission, MissingAssignment, Reveal, Waiting } from './ParticipantScenes'
import Wishlist from './Wishlist'
import { Scene, SceneHeading } from './SceneKit'
import {
  changeParticipant, checkInvitation, demoInvite, drawEvent, eventStatus, isPrototypeStorage, joinEvent,
  loadPrototype, lookupRecovery, makeEvent, persistPrototype, readPrototype, recipientFor, replaceEvent, sessionFor,
  type Participant, type Prototype, type SantaEvent,
} from './mock'
import './App.css'
import './Scenes.css'

const Preview = import.meta.env.DEV ? lazy(() => import('./Preview')) : null
type Variant = 'normal' | 'empty' | 'loading' | 'error'
type UpdatePerson = (update: (person: Participant) => Participant) => boolean

function Play({ event, person, now, edit, update }: { event: SantaEvent; person: Participant; now: number; edit: boolean; update: UpdatePerson }) {
  const navigate = useNavigate()
  const [presenting, setPresenting] = useState(false)
  const status = eventStatus(event, now)
  const recipient = recipientFor(event, person)
  const scene = status === 'COMPLETED' ? 'finished' : edit ? 'edit' : status !== 'DRAWN' ? 'waiting'
    : !recipient ? 'missing' : presenting || person.status === 'JOINED' ? 'reveal' : 'mission'
  const previous = useRef(scene)
  useEffect(() => {
    if (previous.current === scene) return
    previous.current = scene
    document.querySelector<HTMLElement>('.scene-page h1')?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [scene])

  if (scene === 'finished') return <Complete event={event} person={person} />
  if (scene === 'edit') return <Scene number="03" title="" tone="letter" back={{ href: `/play/${event.id}`, label: 'Назад' }}>
    <Wishlist mode="edit" wishes={person.wishes} onChange={wishes => update(item => ({ ...item, wishes }))}
      onFinish={wishes => { if (update(item => ({ ...item, wishes }))) navigate(`/play/${event.id}`) }}
      onBack={() => navigate(`/play/${event.id}`)} />
  </Scene>
  if (scene === 'waiting') return <Waiting event={event} person={person} now={now} setNotifications={notifications => { update(item => ({ ...item, notifications })) }} />
  if (!recipient) return <MissingAssignment />
  if (scene === 'reveal') return <Reveal recipient={recipient} onShown={() => {
    setPresenting(true)
    if (person.status === 'JOINED') update(item => item.status === 'JOINED' ? { ...item, status: 'RECIPIENT_REVEALED' } : item)
  }} onFinish={() => {
    if (person.status !== 'JOINED' || update(item => ({ ...item, status: 'RECIPIENT_REVEALED' }))) setPresenting(false)
  }} />
  return <Mission event={event} person={person} recipient={recipient}
    toggleReady={() => { update(item => ({ ...item, status: item.status === 'GIFT_READY' ? 'RECIPIENT_REVEALED' : 'GIFT_READY' })) }}
    replay={() => setPresenting(true)} />
}

function PrototypeApp() {
  const [state, setState] = useState(loadPrototype)
  const latest = useRef(state)
  const [now, setNow] = useState(Date.now)
  const [storageError, setStorageError] = useState(false)
  const [previewStep, setPreviewStep] = useState(0)
  const [previewVersion, setPreviewVersion] = useState(0)
  const [variant, setVariant] = useState<Variant>('normal')
  const [replay, setReplay] = useState(false)
  const route = useLocation()
  const navigate = useNavigate()
  const previousPath = useRef(route.pathname)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    const realign = (event: StorageEvent) => {
      if (!isPrototypeStorage(event.key)) return
      latest.current = loadPrototype()
      setState(latest.current)
      setNow(Date.now())
    }
    window.addEventListener('storage', realign)
    return () => { window.clearInterval(timer); window.removeEventListener('storage', realign) }
  }, [])
  useEffect(() => {
    if (previousPath.current === route.pathname) return
    previousPath.current = route.pathname
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('.scene-page h1')?.focus({ preventScroll: true })
  }, [route.pathname])

  function commit(change: (snapshot: Prototype) => Prototype) {
    const snapshot = readPrototype() ?? latest.current
    const next = change(snapshot)
    if (next === snapshot) return false
    try { persistPrototype(next) } catch {
      setStorageError(true)
      return false
    }
    latest.current = next
    setState(next)
    setStorageError(false)
    return true
  }

  function updateEvent(id: string, change: (event: SantaEvent) => SantaEvent) {
    return commit(snapshot => {
      if (!snapshot.admin) return snapshot
      const current = snapshot.events.find(event => event.id === id)
      if (!current || current.unavailable) return snapshot
      const next = change(current)
      return next === current ? snapshot : replaceEvent(snapshot, next)
    })
  }

  function updatePerson(id: string, change: (person: Participant) => Participant) {
    return commit(snapshot => {
      const event = snapshot.events.find(event => event.id === id)
      const person = sessionFor(snapshot, event)
      if (!event || !person || event.unavailable || event.status === 'COMPLETED') return snapshot
      const next = change(person)
      return next === person ? snapshot : changeParticipant(snapshot, event, next)
    })
  }

  const [area, slug, subpage, extra] = route.pathname.split('/').filter(Boolean)
  const query = new URLSearchParams(route.search)
  let content

  const invalidPath = extra || (area === 'join' && (!slug || subpage)) || (area === 'play' && (!slug || (subpage && subpage !== 'wishes')))
    || (area === 'admin' && slug && !(slug === 'new' && !subpage) && !(slug === 'events' && subpage))
    || (area === 'recover' && slug) || (area && !['join', 'play', 'admin', 'recover'].includes(area))

  if (invalidPath) {
    content = <UnavailableScene reason="invalid" />
  } else if (area === 'admin') {
    const active = slug === 'events' ? state.events.find(event => event.id === subpage && !event.unavailable) : state.events.find(event => !event.unavailable)
    if (!state.admin) {
      content = <AdminLogin login={() => { if (commit(snapshot => ({ ...snapshot, admin: true })) && !slug && active) navigate(`/admin/events/${active.id}`, { replace: true }) }} />
    } else if (slug === 'new') {
      content = <CreateEvent now={now} save={fields => {
        const event = makeEvent(fields)
        if (commit(snapshot => snapshot.admin ? { ...snapshot, events: [...snapshot.events, event] } : snapshot)) {
          navigate(`/admin/events/${event.id}`, { state: { created: true } })
        }
      }} />
    } else if (!active) {
      content = <Navigate to="/admin/new" replace />
    } else {
      const update = (change: (event: SantaEvent) => SantaEvent) => updateEvent(active.id, change)
      content = <Dashboard key={active.id} state={state} event={active} now={now} created={route.state?.created === true}
        update={fields => update(current => (current.status === 'REGISTRATION' || current.status === 'LOCKED')
          && fields.capacity >= current.people.length ? { ...current, ...fields } : current)}
        close={() => update(current => eventStatus(current, Date.now()) === 'REGISTRATION' ? { ...current, status: 'LOCKED' } : current)}
        reopen={() => update(current => eventStatus(current, Date.now()) === 'LOCKED' && current.deadline > Date.now() ? { ...current, status: 'REGISTRATION' } : current)}
        draw={() => update(current => {
          const time = Date.now()
          return eventStatus(current, time) === 'REGISTRATION' ? drawEvent({ ...current, status: 'LOCKED' }, time) : drawEvent(current, time)
        })}
        complete={() => update(current => current.status === 'DRAWN' ? { ...current, status: 'COMPLETED', completedAt: Date.now() } : current)}
        remove={id => update(current => current.status === 'REGISTRATION' || current.status === 'LOCKED' ? { ...current, people: current.people.filter(person => person.id !== id) } : current)}
        logout={() => { if (commit(snapshot => ({ ...snapshot, admin: false }))) navigate('/admin', { replace: true }) }} />
    }
  } else if (area === 'recover') {
    content = <Recover key={route.search} initialKey={query.get('key') ?? ''} recover={input => {
      const found = lookupRecovery(readPrototype() ?? latest.current, input)
      if (found.reason || !('event' in found)) return found.reason ?? 'invalid'
      const { event, person } = found
      if (commit(snapshot => ({ ...snapshot, sessions: { ...snapshot.sessions, [event.id]: person.id } }))) {
        navigate(`/play/${event.id}`, { replace: true })
      }
    }} />
  } else if (area === 'play') {
    const event = state.events.find(item => item.id === slug)
    const person = sessionFor(state, event)
    if (!event || event.unavailable) content = <UnavailableScene reason="deleted" />
    else if (!person) {
      content = <Scene number="11" title="" tone="mission" back={{ href: '/', label: 'К приглашению' }}>
        <div className="utility-layout"><SceneHeading title="Нужен личный ключ" note="Эта страница открывается после регистрации. Если ты уже участвовал, восстанови доступ." />
          <Link className="minor-action" to="/recover">Восстановить доступ</Link></div>
      </Scene>
    } else {
      const update: UpdatePerson = change => updatePerson(event.id, change)
      const recipient = recipientFor(event, person)
      content = replay && import.meta.env.DEV && recipient
        ? <Reveal key={previewVersion} recipient={recipient} onShown={() => undefined} onFinish={() => setReplay(false)} />
        : <Play key={`${event.id}-${person.id}-${previewVersion}`} event={event} person={person} now={now} edit={subpage === 'wishes'} update={update} />
    }
  } else {
    const event = state.events.find(item => item.invite === (area === 'join' ? slug : demoInvite))
    const person = sessionFor(state, event)
    const reason = checkInvitation(event, now)
    if (event && !event.unavailable && person) content = <Navigate to={`/play/${event.id}`} replace />
    else if (reason || !event) content = <UnavailableScene reason={reason ?? 'invalid'} />
    else content = <Onboarding key={`${event.id}-${previewVersion}`} event={event} initial={previewStep} join={(name, wishes) => {
      if (commit(snapshot => {
        const current = snapshot.events.find(item => item.id === event.id)
        return current ? joinEvent(snapshot, current, name, wishes, Date.now()) : snapshot
      })) navigate(`/play/${event.id}`, { replace: true })
      else setNow(Date.now())
    }} />
  }

  if (import.meta.env.DEV && (variant === 'loading' || variant === 'error')) {
    content = <Scene number="—" title="" tone="mission"><SceneHeading title={variant === 'loading' ? 'Доставляем письмо…' : 'Письмо не дошло'} note={variant === 'loading' ? 'Загрузка данных события.' : 'Не удалось прочитать данные события.'} />
      {variant === 'loading' ? <progress aria-label="Загрузка" /> : <button className="minor-action" type="button" onClick={() => setVariant('normal')}>Повторить</button>}</Scene>
  }

  return <div className="santa-app">
    {content}
    {storageError && <p className="storage-error" role="alert">Браузер не смог сохранить данные. Освободи место в хранилище и попробуй снова.</p>}
    {Preview && <Suspense fallback={null}><Preview state={state} variant={variant} setVariant={setVariant} open={(next, path, step = 0, shouldReplay = false) => {
      if (!commit(() => next)) return
      setPreviewStep(step)
      setPreviewVersion(value => value + 1)
      setReplay(shouldReplay)
      navigate(path)
    }} /></Suspense>}
  </div>
}

export default function App() {
  return <BrowserRouter><PrototypeApp /></BrowserRouter>
}
