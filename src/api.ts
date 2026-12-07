import { ConvexReactClient } from 'convex/react'
import type { ParticipantStatus, PublicEventInfo, Wish } from '../convex/santa'

const url = import.meta.env.VITE_CONVEX_URL
export const convex = url ? new ConvexReactClient(url) : null

const KEYS_STORE = 'secret-santa-keys-v1'
const TOKEN_STORE = 'secret-santa-admin-token-v1'

function readStore(store: string): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(store) ?? '{}') as Record<string, string>
  } catch {
    return {}
  }
}

function writeStore(store: string, value: Record<string, string>) {
  try {
    localStorage.setItem(store, JSON.stringify(value))
  } catch {
    /* Хранилище недоступно — сессия живёт только до перезагрузки. */
  }
}

/** Личный ключ участника (для восстановления доступа), хранится по событию. */
export function getParticipantKey(eventId: string): string {
  return readStore(KEYS_STORE)[eventId] ?? ''
}

export function setParticipantKey(eventId: string, key: string) {
  const store = readStore(KEYS_STORE)
  store[eventId] = key
  writeStore(KEYS_STORE, store)
}

/** Токен организатора для скрытого админ-маршрута. */
export function getAdminToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORE) ?? ''
  } catch {
    return ''
  }
}

export function setAdminToken(token: string) {
  try {
    localStorage.setItem(TOKEN_STORE, token)
  } catch {
    /* Игнорируем. */
  }
}

export function clearAdminToken() {
  try {
    localStorage.removeItem(TOKEN_STORE)
  } catch {
    /* Игнорируем. */
  }
}

export function invitationUrl(invite: string) {
  return `${location.origin}/join/${invite}`
}

export function recoveryUrl(key: string) {
  return `${location.origin}/recover?key=${encodeURIComponent(key)}`
}

/** Форма ответа myState: только свои данные и свой получатель. */
export type MyStatePerson = {
  id: string; name: string; status: ParticipantStatus; notifications: boolean; wishes: Wish[]
}
export type MyStateOk = {
  kind: 'ok'
  event: PublicEventInfo
  person: MyStatePerson
  recipient: { name: string; wishes: Wish[] } | null
}