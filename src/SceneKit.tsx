import { ArrowLeft, ArrowRight, Check, Copy } from 'lucide-react'
import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PostalMark } from './PosterArt'

export function Scene({ number, title, tone, eyebrow, back, children, decoration }: {
  number: string; title: string; tone: string; eyebrow?: string
  back?: { label: string; href: string }; children: ReactNode; decoration?: ReactNode
}) {
  const heading = useId()
  const participantChapter = ['04', '05', '06', '07'].includes(number)
  return (
    <main className={`scene-page tone-${tone}`} aria-labelledby={title ? heading : undefined}>
      <div className="poster scene-paper">
        <div className="poster-grain" aria-hidden="true" />
        {decoration}
        <header className="poster-header scene-top">
          {back
            ? <Link className="back" to={back.href}><ArrowLeft size={18} aria-hidden="true" /> {back.label}</Link>
            : <Link to="/" className="wordmark"><PostalMark /><span>Secret<br />Santa</span></Link>}
          <span className="edition">Зима 2026</span>
        </header>
        {title ? <div className="scene-body"><SceneHeading id={heading} title={title} eyebrow={eyebrow} />{children}</div> : <div className="scene-body">{children}</div>}
        <footer className="poster-footer scene-bottom">
          <span>Тайный Санта</span>
          <span className="scene-number" aria-label={`Сцена ${number}`}><strong>{number}</strong>{participantChapter && <><span />07</>}</span>
        </footer>
      </div>
    </main>
  )
}

export function SceneHeading({ title, eyebrow, id, note }: { title: string; eyebrow?: string; id?: string; note?: string }) {
  return <div className="scene-heading">
    {eyebrow && <p className="postal-kicker">{eyebrow}</p>}
    <h1 id={id} tabIndex={-1}>{title}</h1>
    {note && <p className="scene-note">{note}</p>}
  </div>
}

export function Action({ children, onClick, type = 'button', disabled }: {
  children: ReactNode; onClick?: () => void; type?: 'button' | 'submit'; disabled?: boolean
}) {
  return <button type={type} className="action action-ink scene-action" onClick={onClick} disabled={disabled}>{children}<ArrowRight size={19} aria-hidden="true" /></button>
}

export function CopyField({ value, label }: { value: string; label: string }) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setMessage('Ссылка скопирована')
    } catch {
      field.current?.focus()
      field.current?.select()
      setMessage('Скопируй выделенную ссылку вручную')
    }
  }
  return <div className="copy-field">
    <label htmlFor={id}>{label}</label>
    <div><input id={id} ref={field} readOnly value={value} /><button type="button" className="minor-action" onClick={() => void copy()} aria-label={`Скопировать: ${label}`} title="Скопировать">{message === 'Ссылка скопирована' ? <Check size={18} /> : <Copy size={18} />}</button></div>
    <span className="copy-feedback" role="status">{message}</span>
  </div>
}

export function Confirm({ title, description, label, onConfirm, disabled }: {
  title: string; description: string; label: string; onConfirm: () => void; disabled?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  const detail = useId()
  return <>
    <Action onClick={() => dialog.current?.showModal()} disabled={disabled}>{label}</Action>
    <dialog ref={dialog} className="confirm-paper" aria-labelledby={heading} aria-describedby={detail}>
      <h2 id={heading}>{title}</h2><p id={detail}>{description}</p>
      <div className="action-row">
        <button type="button" className="minor-action" onClick={() => dialog.current?.close()}>Отмена</button>
        <Action onClick={() => { dialog.current?.close(); onConfirm() }}>{label}</Action>
      </div>
    </dialog>
  </>
}
