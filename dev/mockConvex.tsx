/**
 * Мок Convex-бэкенда для локальной разработки и e2e-визуальных проверок.
 *
 * Подключается vite-алиасом на `convex/react`, когда VITE_MOCK_CONVEX=1
 * (см. vite.config.ts). Полностью изолирован от production-данных:
 * хранит события в памяти браузера и зеркалирует логику convex/events.ts.
 *
 * window.__mockConvex — управляющий API для тестов: reset(), seed(), db.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  eventStatus, KEY_TTL, newKey,
  type DrawPerson, type PublicEventInfo, type Wish,
} from '../convex/santa'
import { planDraw } from '../convex/santa'

type MockEvent = {
  _id: string; invite: string; name: string; rules: string; budget: number
  deadline: number; exchange: number; capacity: number; peopleCount: number
  status: 'REGISTRATION' | 'LOCKED' | 'DRAWN' | 'COMPLETED'
  completedAt?: number; unavailable?: boolean; drawError?: string
}

type MockParticipant = {
  _id: string; eventId: string; name: string; wishes: Wish[]
  status: 'JOINED' | 'RECIPIENT_REVEALED' | 'GIFT_READY'
  key: string; expires: number; notifications: boolean
}

type MockPair = { _id: string; eventId: string; giverId: string; receiverId: string }

const db = { events: [] as MockEvent[], participants: [] as MockParticipant[], pairs: [] as MockPair[], exclusions: [] as { _id: string; eventId: string }[] }
const SNAPSHOT_KEY = 'secret-santa-mock-db'

let counter = 0
let dropNextJoinResponse = false
const nextId = (prefix: string) => `${prefix}_${++counter}`

const DAY = 86_400_000

function publicEvent(event: MockEvent, now: number): PublicEventInfo {
  return {
    id: event._id, invite: event.invite, name: event.name, rules: event.rules,
    budget: event.budget, deadline: event.deadline, exchange: event.exchange,
    capacity: event.capacity, peopleCount: event.peopleCount,
    status: eventStatus(event, now),
    ...(event.completedAt !== undefined ? { completedAt: event.completedAt } : {}),
  }
}

/** Демо-событие с открытой регистрацией: бюджет 3 000 ₽ — согласован с надписью о сумме подарка. */
function seed(now = Date.now()) {
  db.events.length = 0; db.participants.length = 0; db.pairs.length = 0; db.exclusions.length = 0; counter = 0
  db.events.push({
    _id: nextId('event'), invite: 'winter-2026', name: 'Офисный обмен',
    rules: 'Дарим по вишлисту, без самодельных подарков. Обмен — на работе или по договорённости.',
    budget: 3000, deadline: now + 7 * DAY, exchange: now + 10 * DAY,
    capacity: 12, peopleCount: 0, status: 'REGISTRATION',
  })
  // Событие с проведённой жеребьёвкой: для проверки сцен участника и просмотра пожеланий.
  const drawn: MockEvent = {
    _id: nextId('event'), invite: 'drawn-2026', name: 'Дружеский обмен',
    rules: 'Тёплый обмен между друзьями.', budget: 3000, deadline: now - DAY,
    exchange: now + 3 * DAY, capacity: 8, peopleCount: 3, status: 'DRAWN',
  }
  db.events.push(drawn)
  const people: MockParticipant[] = [
    { _id: nextId('person'), eventId: drawn._id, name: 'Саша', wishes: [{ id: 'w1', name: 'Кружка для какао', description: '', url: '', image: '' }], status: 'JOINED', key: 'santa-testkey-sasha', expires: now + KEY_TTL, notifications: false },
    { _id: nextId('person'), eventId: drawn._id, name: 'Аня', wishes: [{ id: 'w2', name: 'Свеча «хвоя»', description: '', url: 'https://example.com/candle', image: '' }], status: 'JOINED', key: 'santa-testkey-anya', expires: now + KEY_TTL, notifications: false },
    { _id: nextId('person'), eventId: drawn._id, name: 'Боря', wishes: [], status: 'JOINED', key: 'santa-testkey-borya', expires: now + KEY_TTL, notifications: false },
  ]
  db.participants.push(...people)
  // Цикл: Саша → Аня → Боря → Саша.
  const cycle: [number, number][] = [[0, 1], [1, 2], [2, 0]]
  for (const [giver, receiver] of cycle) {
    db.pairs.push({ _id: nextId('pair'), eventId: drawn._id, giverId: people[giver]._id, receiverId: people[receiver]._id })
  }
}

function persist() {
  try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ db, counter })) } catch { /* Local mock persistence is optional. */ }
}
function restore() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY)
    if (!raw) return
    const state = JSON.parse(raw) as { db: typeof db; counter: number }
    db.events.length = 0
    db.participants.length = 0
    db.pairs.length = 0
    db.exclusions.length = 0
    db.events.push(...state.db.events)
    db.participants.push(...state.db.participants)
    db.pairs.push(...state.db.pairs)
    db.exclusions.push(...(state.db.exclusions ?? []))
    counter = state.counter
  } catch { /* Start from the seeded mock data. */ }
}

seed()
restore()

// ---------------------------------------------------------------------------
// Диспетчер функций (зеркало convex/events.ts)
// ---------------------------------------------------------------------------

type QueryResult = unknown

function compute(name: string, args: any): QueryResult {
  switch (name) {
    case 'events:getByInvite': {
      const event = db.events.find(e => e.invite === args.invite)
      if (!event) return { kind: 'unavailable', reason: 'invalid' }
      if (event.unavailable) return { kind: 'unavailable', reason: 'deleted' }
      if (event.status !== 'REGISTRATION' || event.deadline <= args.now) return { kind: 'unavailable', reason: 'closed' }
      if (event.peopleCount >= event.capacity) return { kind: 'unavailable', reason: 'full' }
      return { kind: 'ok', event: publicEvent(event, args.now) }
    }
    case 'events:join': {
      const name = String(args.name).trim()
      if (!name) return { ok: false, reason: 'invalid' }
      const event = db.events.find(e => e.invite === args.invite)
      if (!event) return { ok: false, reason: 'invalid' }
      const prior = db.participants.find(p => (p as MockParticipant & { requestId?: string }).requestId === args.requestId)
      if (prior) return prior.eventId === event._id
        ? { ok: true, participantId: prior._id, eventId: event._id, key: prior.key }
        : { ok: false, reason: 'invalid' }
      if (event.unavailable) return { ok: false, reason: 'deleted' }
      if (event.status !== 'REGISTRATION' || event.deadline <= args.now) return { ok: false, reason: 'closed' }
      if (event.peopleCount >= event.capacity) return { ok: false, reason: 'full' }
      const key = newKey()
      const person: MockParticipant = {
        _id: nextId('person'), eventId: event._id, name,
        wishes: (args.wishes as Wish[]).slice(0, 50), status: 'JOINED',
        key, expires: args.now + KEY_TTL, notifications: false,
      }
      ;(person as MockParticipant & { requestId?: string }).requestId = args.requestId
      db.participants.push(person)
      event.peopleCount += 1
      persist()
      return { ok: true, participantId: person._id, eventId: event._id, key }
    }
    case 'events:myState': {
      const person = db.participants.find(p => p.key === args.key)
      if (!person || person.eventId !== args.eventId) return { kind: 'invalid' }
      const event = db.events.find(e => e._id === args.eventId)
      if (!event) return { kind: 'invalid' }
      if (event.unavailable) return { kind: 'unavailable', reason: 'deleted' }
      let recipient: { name: string; wishes: Wish[] } | null = null
      if (event.status === 'DRAWN' || event.status === 'COMPLETED') {
        const pair = db.pairs.find(p => p.eventId === event._id && p.giverId === person._id)
        if (pair) {
          const receiver = db.participants.find(p => p._id === pair.receiverId)
          if (receiver) recipient = { name: receiver.name, wishes: receiver.wishes }
        }
      }
      return {
        kind: 'ok',
        event: publicEvent(event, args.now),
        person: { id: person._id, name: person.name, status: person.status, notifications: person.notifications, wishes: person.wishes },
        recipient,
      }
    }
    case 'events:reveal': {
      const person = db.participants.find(p => p.key === args.key)
      if (!person) return { ok: false, reason: 'invalid' }
      const event = db.events.find(e => e._id === person.eventId)
      if (!event || (event.status !== 'DRAWN' && event.status !== 'COMPLETED')) return { ok: false, reason: 'not-drawn' }
      const pair = db.pairs.find(p => p.eventId === event._id && p.giverId === person._id)
      if (!pair) return { ok: false, reason: 'invalid' }
      const receiver = db.participants.find(p => p._id === pair.receiverId)
      if (!receiver) return { ok: false, reason: 'invalid' }
      if (person.status === 'JOINED') person.status = 'RECIPIENT_REVEALED'
      return { ok: true, recipient: { name: receiver.name, wishes: receiver.wishes } }
    }
    case 'events:setReady': {
      const person = db.participants.find(p => p.key === args.key)
      if (!person) return { ok: false }
      if (person.status === 'GIFT_READY') { person.status = 'RECIPIENT_REVEALED'; return { ok: true, status: person.status } }
      if (person.status === 'RECIPIENT_REVEALED') { person.status = 'GIFT_READY'; return { ok: true, status: person.status } }
      return { ok: false }
    }
    case 'events:setNotifications': {
      const person = db.participants.find(p => p.key === args.key)
      if (!person) return { ok: false }
      person.notifications = Boolean(args.enabled)
      return { ok: true }
    }
    case 'events:updateWishes': {
      const person = db.participants.find(p => p.key === args.key)
      if (!person) return { ok: false }
      person.wishes = (args.wishes as Wish[]).slice(0, 50)
      return { ok: true }
    }
    case 'events:recover': {
      const key = String(args.key).trim().toUpperCase().replace(/[\s-]/g, '')
      const person = db.participants.find(p => p.key.toUpperCase().replace(/[\s-]/g, '') === key)
      if (!person) return { ok: false, reason: 'invalid' }
      const event = db.events.find(e => e._id === person.eventId)
      if (!event || event.unavailable || person.expires <= args.now) return { ok: false, reason: 'expired' }
      return { ok: true, eventId: event._id, key: person.key }
    }
    case 'admin:login':
      return args.code === 'mock-admin-password' ? { ok: true, token: 'mock-admin-token' } : { ok: false }
    case 'admin:logout':
      return { ok: true }
    case 'admin:listEvents': {
      const all = db.events.filter(event => !event.unavailable).slice().reverse()
      const offset = args.paginationOpts.cursor ? Number(args.paginationOpts.cursor) : 0
      const size = args.paginationOpts.numItems
      const page = all.slice(offset, offset + size).map(event => ({
        id: event._id, invite: event.invite, name: event.name, status: event.status,
        exchange: event.exchange, peopleCount: event.peopleCount, capacity: event.capacity,
      }))
      const next = offset + page.length
      return { page, isDone: next >= all.length, continueCursor: String(next) }
    }
    case 'admin:eventDetail': {
      const event = db.events.find(item => item._id === args.eventId)
      if (!event || event.unavailable) return null
      const people = db.participants.filter(person => person.eventId === event._id)
      const nameOf = new Map(people.map(person => [person._id, person.name]))
      const pairs = db.pairs.filter(pair => pair.eventId === event._id)
      return {
        event: publicEvent(event, eventStatus(event, args.now)),
        people: people.map(person => ({ id: person._id, name: person.name, status: person.status, wishes: person.wishes, notifications: person.notifications })),
        pairs: pairs.map(pair => ({ giverId: pair.giverId, giverName: nameOf.get(pair.giverId) ?? '—', receiverId: pair.receiverId, receiverName: nameOf.get(pair.receiverId) ?? '—' })),
        exclusions: [],
        progress: { revealed: people.filter(person => person.status !== 'JOINED').length, ready: people.filter(person => person.status === 'GIFT_READY').length },
        drawError: event.drawError ?? null,
      }
    }
    case 'admin:listExclusions': {
      const offset = args.paginationOpts.cursor ? Number(args.paginationOpts.cursor) : 0
      return { page: [], isDone: true, continueCursor: String(offset) }
    }
    case 'admin:deleteEvent': {
      const event = db.events.find(item => item._id === args.eventId)
      if (!event || event.name !== args.confirmationName) return { ok: false }
      event.unavailable = true
      db.participants = db.participants.filter(person => person.eventId !== event._id)
      db.pairs = db.pairs.filter(pair => pair.eventId !== event._id)
      db.exclusions = db.exclusions.filter(row => row.eventId !== event._id)
      persist()
      return { ok: true }
    }
    default:
      // Админ-функции мок не реализует: экраны админки не входят в задачу.
      console.warn(`[mockConvex] функция не реализована: ${name}`)
      return undefined
  }
}

/** Жеребьёвка демо-события для ручных сценариев (используется тестами через __mockConvex). */
function drawEvent(invite: string) {
  const event = db.events.find(e => e.invite === invite)
  if (!event) return false
  const people = db.participants.filter(p => p.eventId === event._id)
  if (people.length < 2) return false
  const result = planDraw(people.map((p): DrawPerson => ({ id: p._id })))
  if (!result.ok) return false
  for (const [giverId, receiverId] of Object.entries(result.assignments)) {
    db.pairs.push({ _id: nextId('pair'), eventId: event._id, giverId, receiverId })
  }
  event.status = 'DRAWN'
  return true
}

// ---------------------------------------------------------------------------
// Фейковый convex/react
// ---------------------------------------------------------------------------

const listeners = new Set<() => void>()
function notify() { for (const listener of listeners) listener() }

export function ConvexProvider({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export class ConvexReactClient {
  constructor(_address: string) { /* мок-клиент не нуждается в соединении */ }
}

const functionName = Symbol.for('functionName')

export function useQuery(fn: any, args: any): QueryResult {
  const [, force] = useState(0)
  useEffect(() => {
    const listener = () => force(value => value + 1)
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, [])
  if (args === 'skip') return undefined
  const name = fn?.[functionName]
  if (typeof name !== 'string') return undefined
  return compute(name, args)
}

export function useMutation(fn: any) {
  const name = fn?.[functionName]
  return useCallback(async (input: any) => {
    const result = compute(String(name), input)
    persist()
    notify()
    if (name === 'events:join' && dropNextJoinResponse) {
      dropNextJoinResponse = false
      throw new Error('simulated dropped join response')
    }
    return result
  }, [name])
}

export function usePaginatedQuery(fn: any, args: any, options: { initialNumItems: number }) {
  const [numItems, setNumItems] = useState(options.initialNumItems)
  const result = useQuery(fn, { ...args, paginationOpts: { numItems, cursor: null } }) as { page?: unknown[]; isDone?: boolean } | undefined
  const loadMore = useCallback((count: number) => setNumItems(value => value + count), [])
  return {
    results: result?.page,
    status: result?.isDone ? 'Exhausted' : 'CanLoadMore',
    loadMore,
  }
}

// ---------------------------------------------------------------------------
// Управляющий API для тестов
// ---------------------------------------------------------------------------

declare global {
  interface Window {
    __mockConvex?: {
      reset: () => void
       seed: () => void
       draw: (invite: string) => boolean
       snapshot: () => string
       loadSnapshot: (snapshot: string) => void
       dropNextJoinResponse: () => void
       db: typeof db
    }
  }
}

if (typeof window !== 'undefined') {
  window.__mockConvex = {
    reset: () => {
      seed(); persist(); notify()
    },
    seed: () => { seed(); notify() },
    draw: (invite: string) => { const done = drawEvent(invite); notify(); return done },
    snapshot: () => JSON.stringify({ db, counter }),
    loadSnapshot: (snapshot: string) => {
      try {
        const state = JSON.parse(snapshot) as { db: typeof db; counter: number }
        db.events.splice(0, db.events.length, ...state.db.events)
        db.participants.splice(0, db.participants.length, ...state.db.participants)
        db.pairs.splice(0, db.pairs.length, ...state.db.pairs)
        db.exclusions.splice(0, db.exclusions.length, ...(state.db.exclusions ?? []))
        counter = state.counter
        persist()
        notify()
      } catch { /* Ignore malformed test fixture. */ }
    },
    dropNextJoinResponse: () => { dropNextJoinResponse = true },
    db,
  }
}
