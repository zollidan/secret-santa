import { KeyRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Action, Scene, SceneHeading } from './SceneKit'
import type { Unavailable } from '../convex/santa'

export function Recover({ initialKey, recover }: { initialKey: string; recover: (key: string) => Promise<'invalid' | 'expired' | void> }) {
  const [value, setValue] = useState(initialKey)
  const [reason, setReason] = useState<'invalid' | 'expired'>()
  return <Scene number="11" title="" tone="mission" back={{ label: 'К приглашению', href: '/' }}>
    <div className="utility-layout">
      <SceneHeading title="Вернуться в игру" eyebrow="Восстановление доступа" note="Введи личный ключ из ссылки, которую сохранил после регистрации." />
      <form className="letter-form form-grid" noValidate onSubmit={async event => {
        event.preventDefault()
        setReason((await recover(value)) || undefined)
      }}>
        <KeyRound size={32} aria-hidden="true" />
        <label htmlFor="recovery-key">Личный ключ</label>
        <input id="recovery-key" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={value}
          onChange={event => { setValue(event.target.value); setReason(undefined) }} placeholder="santa-…" aria-invalid={!!reason}
          aria-describedby={reason ? 'recover-error' : undefined} />
        {reason && <p id="recover-error" className="form-error" role="alert">{reason === 'expired' ? 'Срок действия ключа истёк. Свяжись с организатором.' : 'Ключ не найден. Проверь, что скопировал его целиком.'}</p>}
        <Action type="submit">Восстановить доступ</Action>
      </form>
    </div>
  </Scene>
}

const unavailableCopy: Record<Unavailable, [string, string, string]> = {
  invalid: ['Ссылка не найдена', 'Проверь, что открыл приглашение целиком, или попроси организатора прислать его ещё раз.', 'Неверное приглашение'],
  closed: ['Регистрация закрыта', 'Новые участники больше не могут присоединиться. Если ты уже в игре, используй личную ссылку или ключ.', 'Приглашение закрыто'],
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
