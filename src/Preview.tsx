import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { eventStatuses, initialPrototype, newParticipant, type EventStatus, type Prototype } from './mock'
import './Preview.css'

type Variant = 'normal' | 'empty' | 'loading' | 'error'
const screens = ['Приглашение', 'Знакомство', 'Список желаний', 'Ожидание', 'Раскрытие', 'Миссия', 'Финал', 'Вход организатора', 'Создание события', 'Пульт организатора', 'Восстановление', 'Событие недоступно']
const errors = { invalid: 'Неверная ссылка', closed: 'Регистрация закрыта', deleted: 'Событие удалено', full: 'Нет мест' }
type ErrorKind = keyof typeof errors

function fixture(screen: number, override?: EventStatus, empty = false, unavailable: ErrorKind = 'invalid') {
  const now = Date.now()
  const state = initialPrototype(now)
  const event = state.events[0]
  const demo = newParticipant('Саша', [], 'preview')
  const existing = event.people.length
  const isPlaying = screen >= 4 && screen <= 7
  let path = '/'
  let step = 0
  if (screen === 2 || screen === 3) step = screen - 1
  if (isPlaying) {
    event.people.push(demo)
    state.sessions[event.id] = demo.id
    path = `/play/${event.id}`
  }
  event.status = override ?? (screen === 7 ? 'COMPLETED' : screen >= 5 && screen <= 6 ? 'DRAWN' : 'REGISTRATION')
  if (screen === 6) demo.status = 'RECIPIENT_REVEALED'
  if (screen === 7) { demo.status = 'GIFT_READY'; event.completedAt = now }
  if (event.status === 'DRAWN' || event.status === 'COMPLETED') {
    event.assignments = Object.fromEntries(event.people.map((person, i) => [person.id, event.people[(i + 1) % event.people.length].id]))
  }
  if (empty && isPlaying) event.people[0].wishes = []
  if (screen === 8) path = '/admin'
  if (screen === 9 || screen === 10) {
    state.admin = true
    path = screen === 9 ? '/admin/new' : `/admin/events/${event.id}`
    if (empty && screen === 10 && event.status === 'REGISTRATION') event.people = []
  }
  if (screen === 11) path = `/recover?key=${encodeURIComponent(event.people[0].key)}`
  if (screen === 12) {
    path = unavailable === 'invalid' ? '/join/unknown' : `/join/${event.invite}`
    if (unavailable === 'closed') event.status = 'LOCKED'
    if (unavailable === 'deleted') event.unavailable = true
    if (unavailable === 'full') event.capacity = existing
  }
  return { state, path, step }
}

export default function Preview({ state, open, variant, setVariant }: {
  state: Prototype; open: (state: Prototype, path: string, step?: number, replay?: boolean) => void
  variant: Variant; setVariant: (value: Variant) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [screen, setScreen] = useState(1)
  const [unavailable, setUnavailable] = useState<ErrorKind>('invalid')
  const route = useLocation()

  function show(next: number, status?: EventStatus, empty = variant === 'empty', reason = unavailable) {
    setScreen(next)
    const data = fixture(next, status, empty, reason)
    open(data.state, data.path, data.step)
  }

  const event = state.events.find(item => route.pathname.includes(item.id)) ?? state.events[0]
  return <aside className="preview-panel" aria-label="Инструменты предпросмотра">
    {expanded && <div className="preview-controls">
      <label>Экран
        <select aria-label="Экран" value={screen} onChange={event => show(Number(event.target.value))}>
          {screens.map((name, i) => <option key={name} value={i + 1}>{String(i + 1).padStart(2, '0')} · {name}</option>)}
        </select>
      </label>
      <label>Роль<select aria-label="Роль" value={route.pathname.startsWith('/admin') ? 'admin' : 'participant'} onChange={event => show(event.target.value === 'admin' ? 10 : 4)}>
        <option value="participant">Участник</option><option value="admin">Организатор</option>
      </select></label>
      <label>Событие<select aria-label="Событие" value={event?.status ?? 'REGISTRATION'} onChange={event => {
        const status = event.target.value as EventStatus
        show(route.pathname.startsWith('/admin') ? 10 : status === 'COMPLETED' ? 7 : status === 'DRAWN' ? 5 : 4, status)
      }}>{eventStatuses.map(status => <option key={status}>{status}</option>)}</select></label>
      <label>Состояние интерфейса<select aria-label="Состояние интерфейса" value={variant} onChange={event => {
        const next = event.target.value as Variant
        setVariant(next)
        if (next === 'empty' || next === 'normal') show(screen, undefined, next === 'empty')
      }}>
        <option value="normal">Обычное</option><option value="empty">Пустое</option><option value="loading">Загрузка</option><option value="error">Ошибка</option>
      </select></label>
      {screen === 12 && <label>Причина<select aria-label="Причина" value={unavailable} onChange={event => {
        const value = event.target.value as ErrorKind
        setUnavailable(value); show(12, undefined, false, value)
      }}>{Object.entries(errors).map(([value, name]) => <option value={value} key={value}>{name}</option>)}</select></label>}
      {screen === 11 && <button type="button" onClick={() => {
        const data = fixture(11)
        data.state.events[0].people[0].expires = Date.now() - 1
        open(data.state, data.path)
      }}>Просрочить ключ</button>}
      <button type="button" onClick={() => { setVariant('normal'); show(4, 'REGISTRATION', false) }}>Симулировать регистрацию</button>
      <button type="button" onClick={() => { setVariant('normal'); show(5, 'DRAWN', false) }}>Симулировать жеребьёвку</button>
      <button type="button" onClick={() => {
        const data = fixture(6)
        setScreen(6); setVariant('normal'); open(data.state, data.path, 0, true)
      }}>Повторить раскрытие</button>
      <button type="button" onClick={() => { setVariant('normal'); show(1, 'REGISTRATION', false) }}>Сбросить демо</button>
    </div>}
    <button className="preview-toggle" type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>Dev preview</button>
  </aside>
}
