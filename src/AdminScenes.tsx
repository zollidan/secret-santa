import { CalendarDays, Gift, LockKeyhole, Plus, Users } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { Action, Confirm, CopyField, Scene, SceneHeading } from './SceneKit'
import { adminCode, dateLabel, eventStatus, invitationUrl, money, type EventFields, type Prototype, type SantaEvent } from './mock'

const stateLabels = { REGISTRATION: 'Регистрация открыта', LOCKED: 'Регистрация закрыта', DRAWN: 'Жеребьёвка прошла', COMPLETED: 'Обмен завершён' }

export function AdminLogin({ login }: { login: () => void }) {
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)
  return <Scene number="08" title="" tone="office" back={{ href: '/', label: 'К приглашению' }}>
    <div className="utility-layout">
      <SceneHeading title="Вход для организатора" eyebrow="Служебная почта" note="Создавай обмены, управляй списком участников и запускай жеребьёвку." />
      <form className="letter-form form-grid" onSubmit={event => {
        event.preventDefault()
        if (code.trim() === adminCode) login()
        else setError(true)
      }}>
        <LockKeyhole size={30} aria-hidden="true" />
        <label htmlFor="admin-code">Код организатора</label>
        <input id="admin-code" type="password" autoComplete="off" value={code} onChange={event => { setCode(event.target.value); setError(false) }} aria-invalid={error} aria-describedby="admin-code-hint" required />
        <p id="admin-code-hint">Демо-код: <code>{adminCode}</code></p>
        {error && <p className="form-error" role="alert">Код не подошёл. Используй демо-код из подсказки.</p>}
        <Action type="submit">Войти</Action>
      </form>
    </div>
  </Scene>
}

function localDate(value: number) {
  const date = new Date(value)
  return new Date(value - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

function EventForm({ event, save, now }: { event?: SantaEvent; save: (fields: EventFields) => boolean | void; now: number }) {
  const id = useId()
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const name = String(data.get('name')).trim()
    const rules = String(data.get('rules')).trim()
    const deadline = new Date(String(data.get('deadline'))).getTime()
    const exchange = new Date(String(data.get('exchange'))).getTime()
    const budget = Number(data.get('budget'))
    const capacity = Number(data.get('capacity'))
    setSaved(false)
    const problem = !name || !rules ? 'Укажи название и правила обмена.'
      : !Number.isFinite(deadline) || !Number.isFinite(exchange) || (!event && deadline <= now) ? 'Выбери будущий срок регистрации и дату обмена.'
        : exchange <= deadline ? 'Обмен должен пройти после окончания регистрации.'
          : !Number.isInteger(budget) || budget < 1 || budget > 1_000_000 ? 'Укажи бюджет от 1 до 1 000 000 ₽.'
            : !Number.isInteger(capacity) || capacity < Math.max(2, event?.people.length ?? 0) || capacity > 100 ? 'Лимит должен быть от 2 до 100 и не меньше текущего числа участников.' : ''
    setError(problem)
    if (problem) return
    if (save({ name, rules, deadline, exchange, budget, capacity }) !== false) setSaved(true)
  }
  return <form className="letter-form form-grid event-form" onSubmit={submit} onChange={() => { setSaved(false); setError('') }}>
    <label htmlFor={`${id}-name`}>Название события</label>
    <input id={`${id}-name`} name="name" defaultValue={event?.name ?? ''} required maxLength={76} placeholder="Например, Зимняя почта" />
    <label htmlFor={`${id}-rules`}>Описание и правила</label>
    <textarea id={`${id}-rules`} name="rules" defaultValue={event?.rules ?? ''} required rows={3} maxLength={850} placeholder="Как и где вы обменяетесь подарками?" />
    <div className="event-form-pair">
      <div><label htmlFor={`${id}-budget`}>Бюджет подарка, ₽</label><input id={`${id}-budget`} type="number" name="budget" defaultValue={event?.budget ?? 2000} required min={1} max={1_000_000} /></div>
      <div><label htmlFor={`${id}-capacity`}>Максимум участников</label><input id={`${id}-capacity`} type="number" name="capacity" defaultValue={event?.capacity ?? 24} required min={Math.max(2, event?.people.length ?? 0)} max={100} /></div>
    </div>
    <div className="event-form-pair event-dates">
      <div><label htmlFor={`${id}-deadline`}>Конец регистрации</label><input id={`${id}-deadline`} type="datetime-local" name="deadline" defaultValue={localDate(event?.deadline ?? (now + 3 * 86_400_000))} required /></div>
      <div><label htmlFor={`${id}-exchange`}>Дата обмена</label><input id={`${id}-exchange`} type="datetime-local" name="exchange" defaultValue={localDate(event?.exchange ?? (now + 7 * 86_400_000))} required /></div>
    </div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {event && saved && <p className="copy-feedback" role="status">Настройки сохранены</p>}
    <Action type="submit">{event ? 'Сохранить настройки' : 'Создать событие'}</Action>
  </form>
}

export function CreateEvent({ save, now }: { save: (fields: EventFields) => void; now: number }) {
  return <Scene number="09" title="" tone="office" back={{ href: '/admin', label: 'К обменам' }}>
    <div className="utility-layout create-layout">
      <SceneHeading title="Создать событие" eyebrow="Новый обмен" note="Назначь бюджет и даты. После создания появится ссылка, которую можно отправить участникам." />
      <EventForm save={save} now={now} />
    </div>
  </Scene>
}

export function Dashboard({ state, event, now, update, close, reopen, draw, complete, remove, logout, created }: {
  state: Prototype; event: SantaEvent; now: number; update: (fields: EventFields) => boolean
  close: () => void; reopen: () => void; draw: () => void; complete: () => void; remove: (id: string) => void
  logout: () => void; created: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [removing, setRemoving] = useState('')
  const status = eventStatus(event, now)
  const before = status === 'REGISTRATION' || status === 'LOCKED'
  const revealed = event.people.filter(person => person.status !== 'JOINED').length
  const ready = event.people.filter(person => person.status === 'GIFT_READY').length
  const invite = invitationUrl(event)
  return <Scene number="10" title="" tone="office">
    <div className="admin-head">
      <SceneHeading title={event.name} eyebrow="Пульт организатора" note={stateLabels[status]} />
      <div className="action-row"><Link className="minor-action" to="/admin/new"><Plus size={18} /> Новый обмен</Link><button type="button" className="minor-action" onClick={logout}>Выйти</button></div>
    </div>
    {created && <p className="admin-notice" role="status">Событие создано. Приглашение готово.</p>}
    {state.events.length > 1 && <nav className="event-tabs" aria-label="Обмены">{state.events.filter(item => !item.unavailable).map(item =>
      <Link to={`/admin/events/${item.id}`} key={item.id} className="minor-action" aria-current={item.id === event.id ? 'page' : undefined}>{item.name}</Link>)}</nav>}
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
          <div className="action-row">
            <button type="button" className="minor-action" aria-expanded={editing} onClick={() => setEditing(!editing)}>Настройки события</button>
            {status === 'REGISTRATION' ? <button className="minor-action" type="button" onClick={close}>Закрыть регистрацию</button>
              : <button className="minor-action" type="button" onClick={reopen} disabled={event.deadline <= now}>Открыть регистрацию</button>}
          </div>
          {status === 'LOCKED' && event.deadline <= now && <p className="fine-print">Чтобы открыть регистрацию снова, продли срок в настройках.</p>}
          {editing && <EventForm event={event} save={update} now={now} />}
          <div className="admin-invite"><CopyField value={invite} label="Приглашение для участников" />
            <QRCodeSVG value={invite} size={104} marginSize={2} title="QR-код приглашения" />
          </div>
        </>}
        {before && <div className="admin-draw">
          <Confirm title="Запустить жеребьёвку?" description="Регистрация закроется. Каждому участнику достанется один получатель. Результат нельзя пересчитать."
            label="Запустить жеребьёвку" onConfirm={draw} disabled={event.people.length < 2} />
          {event.people.length < 2 && <p className="fine-print">Для жеребьёвки нужны хотя бы два участника.</p>}
        </div>}
        {status === 'DRAWN' && <Confirm title="Завершить обмен?" description="Участники увидят финальную открытку. Завершение нельзя отменить." label="Завершить событие" onConfirm={complete} />}
        {status === 'COMPLETED' && event.completedAt && <p>Обмен завершён {dateLabel(event.completedAt, true)}.</p>}
      </div>
      <div className="admin-people">
        <h2 className="section-rule"><Users size={20} aria-hidden="true" /> Участники <span>{event.people.length} / {event.capacity}</span></h2>
        {!before && <dl className="facts progress-facts"><div><dt>Узнали получателя</dt><dd>{revealed} / {event.people.length}</dd></div><div><dt>Подготовили подарок</dt><dd>{ready} / {event.people.length}</dd></div></dl>}
        {event.people.length ? <ul className="roster">
          {event.people.map(person => <li key={person.id}>
            <div><strong>{person.name}</strong><p>{before ? (person.wishes.length ? `Желаний: ${person.wishes.length}` : 'Список пуст')
              : person.status === 'GIFT_READY' ? 'Подарок готов' : person.status === 'RECIPIENT_REVEALED' ? 'Имя открыто' : 'Имя ещё не открыто'}</p></div>
            {before && (removing === person.id ? <div className="action-row">
              <button type="button" className="minor-action" onClick={() => { remove(person.id); setRemoving('') }}>Подтвердить</button>
              <button type="button" className="minor-action" onClick={() => setRemoving('')}>Отмена</button>
            </div> : <button type="button" className="minor-action" aria-label={`Удалить: ${person.name}`} onClick={() => setRemoving(person.id)}>Удалить</button>)}
          </li>)}
        </ul> : <p className="wish-empty">Пока никого нет. Поделись приглашением, чтобы начать собирать участников.</p>}
      </div>
    </div>
  </Scene>
}
