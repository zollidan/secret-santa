import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Action, Scene, SceneHeading } from './SceneKit'
import type { Unavailable } from '../convex/santa'

export function Recover({ initialKey, recover }: { initialKey: string; recover: (key: string) => Promise<'invalid' | 'expired' | 'server' | void> }) {
  const [value, setValue] = useState(initialKey)
  const [reason, setReason] = useState<'invalid' | 'expired' | 'server'>()
  const [loading, setLoading] = useState(false)
  return <Scene number="11" title="" tone="mission" back={{ label: 'К приглашению', href: '/' }}>
    <div className="utility-layout">
      <SceneHeading title="С возвращением!" eyebrow="Вход участника" note="Введи личный код, который получил после регистрации." />
      <form className="letter-form form-grid" noValidate onSubmit={async event => {
        event.preventDefault()
        setLoading(true)
        try { setReason((await recover(value)) || undefined) } finally { setLoading(false) }
      }}>
        <KeyRound size={32} aria-hidden="true" />
        <label htmlFor="recovery-key">Твой личный код</label>
        <input id="recovery-key" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={value}
          onChange={event => { setValue(event.target.value); setReason(undefined) }} placeholder="ABCDE-…" aria-invalid={!!reason}
          aria-describedby={reason ? 'recover-error' : undefined} />
        {reason && <p id="recover-error" className="form-error" role="alert">{reason === 'expired' ? 'Срок действия кода истёк. Свяжись с организатором.' : reason === 'server' ? 'Сервер временно недоступен. Попробуй ещё раз.' : 'Код не найден. Проверь, что скопировал его целиком.'}</p>}
        <Action type="submit" disabled={loading}>{loading ? 'Проверяем код…' : 'Войти в игру'}</Action>
      </form>
    </div>
  </Scene>
}

const unavailableCopy: Record<Unavailable, [string, string, string]> = {
  invalid: ['Ссылка не найдена', 'Проверь, что открыл приглашение целиком, или попроси организатора прислать его ещё раз.', 'Неверное приглашение'],
  closed: ['Регистрация закрыта', 'Новые участники больше не могут присоединиться. Если ты уже в игре, войди по личному коду.', 'Приглашение закрыто'],
  deleted: ['Событие недоступно', 'Этот обмен больше недоступен. Уточни у организатора, есть ли новое приглашение.', 'Событие недоступно'],
  full: ['Все места заняты', 'Достигнут лимит участников. Организатор может увеличить число мест, если обмен ещё открыт.', 'Нет свободных мест'],
}

export function UnavailableScene({ reason }: { reason: Unavailable }) {
  const [title, note, stamp] = unavailableCopy[reason]
  return <Scene number="12" title="" tone="unavailable">
    <div className="unavailable-layout">
      <div className="return-stamp" aria-hidden="true"><span>ПОЧТА</span><strong>↩</strong><span>ВОЗВРАТ</span></div>
      <div><SceneHeading title={title} eyebrow={stamp} note={note} />
        <div className="action-row">
          <Link className="minor-action" to="/">К главной</Link>
          <Link className="minor-action" to="/recover">Восстановить доступ</Link>
        </div>
      </div>
    </div>
  </Scene>
}
