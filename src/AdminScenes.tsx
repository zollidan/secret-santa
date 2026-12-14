import { Component, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarDays, Gift, LockKeyhole, Users } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '../convex/_generated/api'
import type { Id } from '../convex/_generated/dataModel'
import { Action, Confirm, CopyField, Scene, SceneHeading } from './SceneKit'
import { clearAdminToken, invitationUrl, setAdminToken } from './api'
import {
  dateLabel, drawErrorMessages, eventStatus, money,
  type AdminEventDetail, type EventFields, type PublicEventInfo,
} from '../convex/santa'

const stateLabels = { REGISTRATION: 'Регистрация открыта', LOCKED: 'Регистрация закрыта', DRAWN: 'Жеребьёвка прошла', COMPLETED: 'Обмен завершён' }

export function AdminLogin({ onLogin }: { onLogin: (result: { ok: true; token: string } | { ok: false }) => void }) {
  const login = useMutation(api.admin.login)
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  return <Scene number="08" title="" tone="office" back={{ href: '/', label: 'К приглашению' }}>
    <div className="utility-layout">
      <SceneHeading title="Вход для организатора" eyebrow="Служебная почта" note="Создавай обмены, управляй списком участников и запускай жеребьёвку." />
      <form className="letter-form form-grid" onSubmit={async event => {
        event.preventDefault()
        try {
          const result = await login({ code: code.trim() })
          if (result.ok) onLogin(result)
          else setError(true)
        } catch { setError(true) }
      }}>
        <LockKeyhole size={30} aria-hidden="true" />
        <label htmlFor="admin-code">Пароль организатора</label>
        <input id="admin-code" type="password" autoComplete="current-password" value={code}
          onChange={event => { setCode(event.target.value); setError(false) }}
          aria-invalid={error} aria-describedby="admin-code-hint" required />
        <p id="admin-code-hint">Пароль задаётся организатором в настройках сервера.</p>
        {error && <p className="form-error" role="alert">Не удалось войти. Проверь пароль или попробуй позже.</p>}
        <Action type="submit">Войти</Action>
      </form>
    </div>
  </Scene>
}

/**
 * Скрытый админ-маршрут: если токен протух или отозван, бэкенд отклоняет
 * запросы — boundary возвращает форму входа. Кнопки в participant-UI нет.
 */
export class AdminGate extends Component<{ children: ReactNode; onLogin: (token: string) => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    clearAdminToken()
  }
  render() {
    if (this.state.failed) {
      return <AdminLogin onLogin={result => {
        if (result.ok) {
          setAdminToken(result.token)
          this.props.onLogin(result.token)
          this.setState({ failed: false })
        }
      }} />
    }
    return this.props.children
  }
}

function localDate(value: number) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function dateNote(value: string) {
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? dateLabel(ms, true) : ''
}

function DeleteEventDialog({ name, onDelete }: { name: string; onDelete: () => Promise<boolean> }) {
  const [typed, setTyped] = useState('')
  const [open, setOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  function close() {
    setOpen(false)
    setTyped('')
    setError('')
  }
  useEffect(() => {
    if (open) dialog.current?.showModal()
  }, [open])
  return <>
    <button type="button" className="minor-action" onClick={() => setOpen(true)}>Удалить событие</button>
    {open && <dialog ref={dialog} className="confirm-paper" aria-labelledby="delete-event-title" onClose={close}>
      <h2 id="delete-event-title">Удалить «{name}»?</h2>
      <p>Будут удалены участники, личные коды и результаты жеребьёвки. Это действие нельзя отменить.</p>
      <label htmlFor="delete-event-confirm">Введи название события для подтверждения</label>
      <input id="delete-event-confirm" value={typed} onChange={event => setTyped(event.target.value)} />
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="action-row">
        <button type="button" className="minor-action" onClick={close}>Отмена</button>
        <button type="button" className="minor-action" disabled={typed !== name || deleting} onClick={async () => {
          setDeleting(true)
          setError('')
          try {
            const deleted = await onDelete()
            if (!deleted) setError('Название изменилось или событие уже удалено. Закрой окно и подтверди актуальное название.')
          } catch { setError('Не удалось удалить событие. Проверь соединение и попробуй снова.') }
          finally { setDeleting(false) }
        }}>{deleting ? 'Удаляем…' : 'Удалить'}</button>
      </div>
    </dialog>}
  </>
}

function EventForm({ event, save, now }: { event?: PublicEventInfo; save: (fields: EventFields) => Promise<boolean>; now: number }) {
  const id = useId()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [deadline, setDeadline] = useState(() => localDate(event?.deadline ?? (now + 3 * 86_400_000)))
  const [exchange, setExchange] = useState(() => localDate(event?.exchange ?? (now + 7 * 86_400_000)))
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const name = String(data.get('name')).trim()
    const rules = String(data.get('rules')).trim()
    const deadlineMs = new Date(deadline).getTime()
    const exchangeMs = new Date(exchange).getTime()
    const budget = Number(data.get('budget'))
    const capacity = Number(data.get('capacity'))
    setSaved(false)
    const problem = !name || !rules ? 'Укажи название и правила обмена.'
      : !Number.isFinite(deadlineMs) || !Number.isFinite(exchangeMs) || (!event && deadlineMs <= now) ? 'Выбери будущий срок регистрации и дату обмена.'
        : exchangeMs <= deadlineMs ? 'Обмен должен пройти после окончания регистрации.'
          : !Number.isInteger(budget) || budget < 1 || budget > 1_000_000 ? 'Укажи бюджет от 1 до 1 000 000 ₽.'
            : !Number.isInteger(capacity) || capacity < Math.max(2, event?.peopleCount ?? 0) || capacity > 100 ? 'Лимит должен быть от 2 до 100 и не меньше текущего числа участников.' : ''
    setError(problem)
    if (problem) return
    if (await save({ name, rules, budget, deadline: deadlineMs, exchange: exchangeMs, capacity })) setSaved(true)
  }
  return <form className="letter-form form-grid event-form" onSubmit={submit} onChange={() => { setSaved(false); setError('') }}>
    <label htmlFor={`${id}-name`}>Название события</label>
    <input id={`${id}-name`} name="name" defaultValue={event?.name ?? ''} required maxLength={76} placeholder="Например, Зимняя почта" />
    <label htmlFor={`${id}-rules`}>Описание и правила</label>
    <textarea id={`${id}-rules`} name="rules" defaultValue={event?.rules ?? ''} required rows={3} maxLength={850} placeholder="Как и где вы обменяетесь подарками?" />
    <div className="event-form-pair">
      <div><label htmlFor={`${id}-budget`}>Бюджет подарка, ₽</label><input id={`${id}-budget`} type="number" name="budget" defaultValue={event?.budget ?? 2000} required min={1} max={1_000_000} /></div>
      <div><label htmlFor={`${id}-capacity`}>Максимум участников</label><input id={`${id}-capacity`} type="number" name="capacity" defaultValue={event?.capacity ?? 24} required min={Math.max(2, event?.peopleCount ?? 0)} max={100} /></div>
    </div>
    <div className="event-form-pair event-dates">
      <div>
        <label htmlFor={`${id}-deadline`}>Конец регистрации</label>
        <input id={`${id}-deadline`} type="datetime-local" value={deadline} onChange={field => setDeadline(field.target.value)} required />
        {dateNote(deadline) && <p className="field-note">{dateNote(deadline)}</p>}
      </div>
      <div>
        <label htmlFor={`${id}-exchange`}>Дата обмена</label>
        <input id={`${id}-exchange`} type="datetime-local" value={exchange} onChange={field => setExchange(field.target.value)} required />
        {dateNote(exchange) && <p className="field-note">{dateNote(exchange)}</p>}
      </div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {event && saved && <p className="copy-feedback" role="status">Настройки сохранены</p>}
    <Action type="submit">{event ? 'Сохранить настройки' : 'Создать событие'}</Action>
  </form>
}

export function CreateEvent({ token, onSaved }: { token: string; onSaved: (eventId: string) => void }) {
  const createEvent = useMutation(api.admin.createEvent)
  const [now] = useState(() => Date.now())
  return <Scene number="09" title="" tone="office" back={{ href: '/admin', label: 'К обменам' }}>
    <div className="utility-layout create-layout">
      <SceneHeading title="Создать событие" eyebrow="Новый обмен" note="Назначь бюджет и даты. После создания появится ссылка, которую можно отправить участникам." />
      <EventForm now={now} save={async fields => {
        const created = await createEvent({ token, fields })
        if (!created.ok) return false
        onSaved(created.eventId)
        return true
      }} />
    </div>
  </Scene>
}

export function DashboardHost({ token, eventId, now }: { token: string; eventId: string; now: number }) {
  const navigate = useNavigate()
  const location = useLocation()
  const logout = useMutation(api.admin.logout)
  const { results: events, loadMore, status: pageStatus } = usePaginatedQuery(
    api.admin.listEvents, { token }, { initialNumItems: 25 },
  )
  // Keep the subscription stable while the UI clock ticks. Replacing the query
  // every second briefly returns undefined and unmounts the entire dashboard.
  const [queryNow] = useState(Date.now)
  const detail = useQuery(api.admin.eventDetail, { token, eventId: eventId as Id<'events'>, now: queryNow })

  if (detail === undefined || events === undefined) {
    return <Scene number="10" title="" tone="office">
      <div className="utility-layout"><SceneHeading title="Загружаем пульт…" note="Почта организатора в пути." /></div>
    </Scene>
  }
  if (detail === null) {
    return <Scene number="10" title="" tone="office" back={{ href: '/admin', label: 'К обменам' }}>
      <div className="utility-layout"><SceneHeading title="Событие недоступно" note="Обмен удалён или больше не существует." /></div>
    </Scene>
  }
  const currentDetail = {
    ...detail,
    event: { ...detail.event, status: eventStatus(detail.event, now) },
  }
  return <Dashboard detail={currentDetail} events={events} token={token} now={now}
    loadMoreEvents={loadMore} hasMoreEvents={pageStatus === 'CanLoadMore'}
    created={location.state?.created === true}
    onLogout={async () => {
      await logout({ token }).catch(() => undefined)
      clearAdminToken()
      navigate('/admin', { replace: true })
    }} />
}

function Dashboard({ detail, events, token, now, created, onLogout, loadMoreEvents, hasMoreEvents }: {
  detail: AdminEventDetail; events: { id: string; name: string; status: string; exchange: number; peopleCount: number; capacity: number }[]; token: string; now: number
  loadMoreEvents: (numItems: number) => void; hasMoreEvents: boolean
  created: boolean; onLogout: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState('')
  const [exclusionFrom, setExclusionFrom] = useState('')
  const [exclusionTo, setExclusionTo] = useState('')
  const [exclusionError, setExclusionError] = useState('')
  const updateEvent = useMutation(api.admin.updateEvent)
  const closeRegistration = useMutation(api.admin.closeRegistration)
  const reopenRegistration = useMutation(api.admin.reopenRegistration)
  const draw = useMutation(api.admin.draw)
  const complete = useMutation(api.admin.complete)
  const removeParticipant = useMutation(api.admin.removeParticipant)
  const addExclusion = useMutation(api.admin.addExclusion)
  const removeExclusion = useMutation(api.admin.removeExclusion)
  const devCloseNow = useMutation(api.admin.devCloseNow)
  const devAddTestPeople = useMutation(api.admin.devAddTestPeople)
  const devResetDraw = useMutation(api.admin.devResetDraw)
  const deleteEvent = useMutation(api.admin.deleteEvent)
  const { results: exclusions, loadMore: loadMoreExclusions, status: exclusionsStatus } = usePaginatedQuery(
    api.admin.listExclusions, { token, eventId: detail.event.id as Id<'events'> }, { initialNumItems: 100 },
  )
  const navigate = useNavigate()

  const event = detail.event
  const status = event.status
  const before = status === 'REGISTRATION' || status === 'LOCKED'
  const eventId = event.id as Id<'events'>
  const invite = invitationUrl(event.invite)

  return <Scene number="10" title="" tone="office">
    <div className="admin-head">
      <SceneHeading title={event.name} eyebrow="Пульт организатора" note={stateLabels[status]} />
      <div className="action-row">
        <a href="/admin/new" className="minor-action">Создать событие</a>
        <button type="button" className="minor-action" onClick={() => setEditing(!editing)}>Настройки</button>
        <DeleteEventDialog name={event.name} onDelete={async () => {
          const result = await deleteEvent({ token, eventId, confirmationName: event.name })
          if (result.ok) navigate('/admin', { replace: true })
          return result.ok
        }} />
        {before && (status === 'REGISTRATION'
          ? <button type="button" className="minor-action" onClick={() => { void closeRegistration({ token, eventId }) }}>Закрыть регистрацию</button>
          : <button type="button" className="minor-action" onClick={() => { void reopenRegistration({ token, eventId }) }} disabled={event.deadline <= now}>Открыть регистрацию</button>)}
        <button type="button" className="minor-action" onClick={onLogout}>Выйти</button>
      </div>
    </div>
    {created && <p className="admin-notice" role="status">Событие создано. Приглашение готово.</p>}
    <nav className="event-tabs" aria-label="Все события">
      <strong>Все события</strong>
      {events.map(item => <a href={`/admin/events/${item.id}`} key={item.id} className="minor-action"
        aria-current={item.id === event.id ? 'page' : undefined}>{item.name} · {stateLabels[item.status as keyof typeof stateLabels]} · {dateLabel(item.exchange, true)} · {item.peopleCount} участников</a>)}
      {hasMoreEvents && <button type="button" className="minor-action" onClick={() => loadMoreEvents(25)}>Загрузить ещё события</button>}
    </nav>
    <div className="admin-layout">
      <div className="admin-event">
        <h2 className="section-rule">О событии</h2>
        <p>{event.rules}</p>
        <dl className="facts admin-facts">
          <div><dt><Gift size={16} /> Бюджет</dt><dd>{money(event.budget)}</dd></div>
          <div><dt><CalendarDays size={16} /> Обмен</dt><dd>{dateLabel(event.exchange, true)}</dd></div>
          <div><dt>Конец регистрации</dt><dd>{dateLabel(event.deadline, true)}</dd></div>
        </dl>
        {before && <>
          {editing && <EventForm event={event} now={now} save={async fields => {
            const updated = await updateEvent({ token, eventId, fields })
            return updated.ok
          }} />}
          <div className="admin-invite"><CopyField value={invite} label="Приглашение для участников" />
            <QRCodeSVG value={invite} size={104} marginSize={2} title="QR-код приглашения" />
          </div>
          {detail.people.length >= 2 && <div className="admin-exclusions">
            <h2 className="section-rule">Запретные пары</h2>
            <p className="fine-print">Кто не может дарить кому: муж и жена, начальник и подчинённый и т.п.</p>
            <form className="action-row" onSubmit={async formEvent => {
              formEvent.preventDefault()
              setExclusionError('')
              if (!exclusionFrom || !exclusionTo || exclusionFrom === exclusionTo) {
                setExclusionError('Выбери двух разных участников.')
                return
              }
              const result = await addExclusion({ token, eventId, fromId: exclusionFrom as Id<'participants'>, toId: exclusionTo as Id<'participants'> })
              if (!result.ok) setExclusionError(result.reason === 'duplicate' ? 'Такая пара уже запрещена.' : 'Не удалось добавить пару.')
              else { setExclusionFrom(''); setExclusionTo('') }
            }}>
              <select aria-label="Даритель" value={exclusionFrom} onChange={field => setExclusionFrom(field.target.value)}>
                <option value="">Кто</option>
                {detail.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
              <span>не дарит</span>
              <select aria-label="Получатель" value={exclusionTo} onChange={field => setExclusionTo(field.target.value)}>
                <option value="">Кому</option>
                {detail.people.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
              <button type="submit" className="minor-action">Запретить</button>
            </form>
            {exclusionError && <p className="form-error" role="alert">{exclusionError}</p>}
            {!!exclusions?.length && <ul className="roster">
              {exclusions.map(exclusion => <li key={exclusion.id}>
                <div><strong>{exclusion.fromName}</strong><p>не дарит <strong>{exclusion.toName}</strong></p></div>
                <button type="button" className="minor-action" aria-label={`Снять запрет: ${exclusion.fromName} → ${exclusion.toName}`}
                  onClick={() => { void removeExclusion({ token, eventId, exclusionId: exclusion.id as Id<'exclusions'> }) }}>Снять</button>
              </li>)}
            </ul>}
            {exclusionsStatus === 'CanLoadMore' && <button type="button" className="minor-action"
              onClick={() => loadMoreExclusions(100)}>Показать ещё запретные пары</button>}
          </div>}
          <div className="admin-draw">
            <Confirm title="Запустить жеребьёвку?" description="Регистрация закроется. Каждому участнику достанется один получатель. Результат нельзя пересчитать."
              label="Запустить жеребьёвку" onConfirm={() => { void draw({ token, eventId }) }} disabled={detail.people.length < 2} />
            {detail.people.length < 2 && <p className="fine-print">Для жеребьёвки нужны хотя бы два участника.</p>}
          </div>
        </>}
        {detail.drawError && <p className="form-error" role="alert">{drawErrorMessages[detail.drawError as keyof typeof drawErrorMessages] ?? detail.drawError}</p>}
        {status === 'DRAWN' && <Confirm title="Завершить обмен?" description="Участники увидят финальную открытку. Завершение нельзя отменить." label="Завершить событие" onConfirm={() => { void complete({ token, eventId }) }} />}
        {status === 'COMPLETED' && event.completedAt && <p>Обмен завершён {dateLabel(event.completedAt, true)}.</p>}
        {(status === 'DRAWN' || status === 'COMPLETED') && <div className="admin-pairs">
          <h2 className="section-rule">Кто кому</h2>
          <ul className="roster">
            {detail.pairs.map(pair => <li key={pair.giverId}>
              <div><strong>{pair.giverName}</strong><p>дарит <strong>{pair.receiverName}</strong></p></div>
            </li>)}
          </ul>
        </div>}
        {import.meta.env.DEV && <div className="admin-dev">
          <h2 className="section-rule">Симуляция (dev)</h2>
          <p className="fine-print">Прогон полного продакшн-флоу без ожидания реальных дат.</p>
          <div className="action-row">
            {before && <button type="button" className="minor-action"
              onClick={() => { void devCloseNow({ token, eventId }) }}>Счётчик закончился → жеребьёвка</button>}
            {status === 'REGISTRATION' && <button type="button" className="minor-action"
              onClick={() => { void devAddTestPeople({ token, eventId, count: 3 }) }}>+3 тестовых участника</button>}
            {status === 'DRAWN' && <button type="button" className="minor-action"
              onClick={() => { void devResetDraw({ token, eventId }) }}>Перезапуск жеребьёвки</button>}
          </div>
        </div>}
      </div>
      <div className="admin-people">
        <h2 className="section-rule"><Users size={20} aria-hidden="true" /> Участники <span>{event.peopleCount} / {event.capacity}</span></h2>
        {!before && <dl className="facts progress-facts">
          <div><dt>Узнали получателя</dt><dd>{detail.progress.revealed} / {detail.people.length}</dd></div>
          <div><dt>Подготовили подарок</dt><dd>{detail.progress.ready} / {detail.people.length}</dd></div>
        </dl>}
        {detail.people.length ? <ul className="roster">
          {detail.people.map(person => <li key={person.id}>
            <div><strong>{person.name}</strong><p>{before
              ? (person.wishes.length ? `Желаний: ${person.wishes.length}` : 'Список пуст')
              : person.status === 'GIFT_READY' ? 'Подарок готов'
                : person.status === 'RECIPIENT_REVEALED' ? 'Имя открыто' : 'Имя ещё не открыто'}</p></div>
            {before && (removing === person.id
              ? <div className="action-row">
                <button type="button" className="minor-action"
                  onClick={() => { void removeParticipant({ token, eventId, participantId: person.id as Id<'participants'> }); setRemoving('') }}>Подтвердить</button>
                <button type="button" className="minor-action" onClick={() => setRemoving('')}>Отмена</button>
              </div>
              : <button type="button" className="minor-action" aria-label={`Удалить: ${person.name}`} onClick={() => setRemoving(person.id)}>Удалить</button>)}
          </li>)}
        </ul> : <p className="wish-empty">Пока никого нет. Поделись приглашением, чтобы начать собирать участников.</p>}
      </div>
    </div>
  </Scene>
}
