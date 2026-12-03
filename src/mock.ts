export type EventStatus = 'REGISTRATION' | 'LOCKED' | 'DRAWN' | 'COMPLETED'
export type ParticipantStatus = 'GUEST' | 'JOINED' | 'RECIPIENT_REVEALED' | 'GIFT_READY'
export type Wish = { id: string; name: string; description: string; url: string; image: string }
export type EventFields = {
  name: string; rules: string; budget: number; deadline: number; exchange: number; capacity: number
}
export type Participant = {
  id: string; name: string; wishes: Wish[]; status: Exclude<ParticipantStatus, 'GUEST'>
  key: string; expires: number; notifications: boolean
}
export type SantaEvent = EventFields & {
  id: string; invite: string; status: EventStatus; people: Participant[]
  assignments: Record<string, string>; completedAt?: number; unavailable?: boolean
}
export type Prototype = { events: SantaEvent[]; sessions: Record<string, string>; admin: boolean }
export type Unavailable = 'invalid' | 'closed' | 'deleted' | 'full'

export const demoInvite = 'winter-2026'
export const adminCode = 'santa2026'
export const eventStatuses: EventStatus[] = ['REGISTRATION', 'LOCKED', 'DRAWN', 'COMPLETED']
const storageKey = 'secret-santa-prototype-v1'
const day = 86_400_000
const longLife = 180 * day

function illustration(kind: 'book' | 'mug') {
  const shape = kind === 'book'
    ? '<path d="M37 39 85 25l42 19v88l-51 16-39-21z" fill="#6245a0"/><path d="m37 39 43 20 47-15-42-19z" fill="#e0c8ff"/><path d="m80 59 47-15v88l-47 16z" fill="#a584e9"/><path d="M93 70v40l7-7 6 3V66" fill="#edfa9e"/><path d="m47 59 22 10m-22 8 22 10" stroke="#f4e4ff" stroke-width="3"/>'
    : '<path d="M110 66h11c27 0 24 48-7 48h-6" fill="none" stroke="#a62752" stroke-width="11"/><path d="M40 57h78l-6 63c-3 27-66 26-69 0z" fill="#bf3f64"/><ellipse cx="79" cy="57" rx="39" ry="13" fill="#f3a5ab"/><ellipse cx="79" cy="59" rx="30" ry="7" fill="#512949"/><path d="M78 77v44m-18-32 36 21m0-21-36 21" stroke="#fff4d6" stroke-width="4"/>'
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160"><rect width="160" height="160" fill="${kind === 'book' ? '#e5f1cb' : '#f2d5ec'}"/><ellipse cx="82" cy="140" rx="52" ry="8" fill="#4a2753" opacity=".16"/>${shape}</svg>`)}`
}

export function newParticipant(name: string, wishes: Wish[] = [], id: string = crypto.randomUUID()): Participant {
  return {
    id, name, wishes, status: 'JOINED',
    key: `santa-${crypto.randomUUID().slice(0, 13)}`,
    expires: Date.now() + longLife, notifications: false,
  }
}

export function initialPrototype(now = Date.now()): Prototype {
  const date = new Date(now)
  let exchange = new Date(date.getFullYear(), 11, 27, 18).getTime()
  if (exchange < now + 4 * day) exchange = new Date(date.getFullYear() + 1, 11, 27, 18).getTime()
  const people = [
    newParticipant('Мира', [
      { id: 'mug', name: 'Кружка для какао', description: 'Керамическая, большая. Цвет — на твой вкус.', url: 'https://example.com/cocoa-mug', image: illustration('mug') },
      { id: 'book', name: 'Блокнот для рисунков', description: 'Бумага без линовки, формат примерно А5.', url: '', image: illustration('book') },
    ], 'mira'),
    newParticipant('Лёва', [
      { id: 'sketch', name: 'Блокнот для набросков', description: 'Подойдёт любой с плотной бумагой.', url: 'https://example.com/sketchbook', image: illustration('book') },
    ], 'lev'),
    newParticipant('Ника', [
      { id: 'cup', name: 'Керамическая кружка', description: 'Люблю тёплые цвета и простые формы.', url: 'https://example.com/ceramic-mug', image: illustration('mug') },
    ], 'nika'),
  ]
  const demo: SantaEvent = {
    id: 'winter', invite: demoInvite, name: 'Зимняя почта',
    rules: 'Подготовь один подарок в пределах бюджета. Имя своего получателя держи в тайне до обмена.',
    budget: 2000, deadline: now + 3 * day, exchange, capacity: 24,
    status: 'REGISTRATION', people, assignments: {},
  }
  return { events: [demo], sessions: {}, admin: false }
}

export function readPrototype(): Prototype | undefined {
  try {
    const raw = localStorage.getItem(storageKey)
    if (raw) {
      const state = JSON.parse(raw) as Prototype
      if (Array.isArray(state.events) && state.sessions && typeof state.admin === 'boolean') return state
    }
  } catch { /* Start with demo data if browser storage is unavailable or invalid. */ }
}

export function loadPrototype(): Prototype {
  return readPrototype() ?? initialPrototype()
}

export function persistPrototype(state: Prototype) {
  localStorage.setItem(storageKey, JSON.stringify(state))
}

export function isPrototypeStorage(key: string | null) {
  return key === storageKey || key === null
}

export function eventStatus(event: SantaEvent, now: number): EventStatus {
  return event.status === 'REGISTRATION' && event.deadline <= now ? 'LOCKED' : event.status
}

export function sessionFor(state: Prototype, event: SantaEvent | undefined) {
  return event?.people.find(person => person.id === state.sessions[event.id])
}

export function checkInvitation(event: SantaEvent | undefined, now: number): Unavailable | undefined {
  if (!event) return 'invalid'
  if (event.unavailable) return 'deleted'
  if (eventStatus(event, now) !== 'REGISTRATION') return 'closed'
  if (event.people.length >= event.capacity) return 'full'
}

export function replaceEvent(state: Prototype, next: SantaEvent): Prototype {
  return { ...state, events: state.events.map(event => event.id === next.id ? next : event) }
}

export function changeParticipant(state: Prototype, event: SantaEvent, person: Participant): Prototype {
  return replaceEvent(state, { ...event, people: event.people.map(item => item.id === person.id ? person : item) })
}

export function joinEvent(state: Prototype, event: SantaEvent, name: string, wishes: Wish[], now: number) {
  if (sessionFor(state, event) || checkInvitation(event, now) || !name.trim()) return state
  const person = newParticipant(name.trim(), wishes)
  return {
    ...replaceEvent(state, { ...event, people: [...event.people, person] }),
    sessions: { ...state.sessions, [event.id]: person.id },
  }
}

export function makeEvent(fields: EventFields): SantaEvent {
  const id = crypto.randomUUID()
  return { ...fields, id, invite: id.slice(0, 13), status: 'REGISTRATION', people: [], assignments: {} }
}

export function drawEvent(event: SantaEvent, now: number): SantaEvent {
  if (eventStatus(event, now) !== 'LOCKED' || event.people.length < 2) return event
  // A single cycle gives each participant exactly one recipient, with no self-matches.
  const people = event.people.slice()
  for (let i = people.length - 1; i > 0; i--) {
    const index = Math.floor(Math.random() * (i + 1))
    ;[people[i], people[index]] = [people[index], people[i]]
  }
  return {
    ...event, status: 'DRAWN',
    assignments: Object.fromEntries(people.map((person, i) => [person.id, people[(i + 1) % people.length].id])),
  }
}

export function recipientFor(event: SantaEvent, person: Participant) {
  if (event.status !== 'DRAWN') return undefined
  return event.people.find(item => item.id === event.assignments[person.id])
}

export function lookupRecovery(state: Prototype, input: string, now = Date.now()) {
  const key = input.trim().toLowerCase()
  for (const event of state.events) {
    const person = event.people.find(item => item.key === key)
    if (person) return person.expires > now && !event.unavailable
      ? { event, person, reason: null }
      : { reason: 'expired' as const }
  }
  return { reason: 'invalid' as const }
}

export function countdown(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
}

export const money = (value: number) => new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)
export const dateLabel = (value: number, year = false) => new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(value)
export const invitationUrl = (event: SantaEvent) => `${location.origin}/join/${event.invite}`
export const recoveryUrl = (person: Participant) => `${location.origin}/recover?key=${encodeURIComponent(person.key)}`
