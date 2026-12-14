import { ConvexReactClient } from 'convex/react'
import type { ParticipantStatus, PublicEventInfo, Wish } from '../convex/santa'

const url = import.meta.env.VITE_CONVEX_URL
export const convex = url ? new ConvexReactClient(url) : null

const KEYS_STORE = 'secret-santa-keys-v1'
const TOKEN_STORE = 'secret-santa-admin-token-v1'
const PENDING_STORE = 'secret-santa-pending-v1'
const memoryStores = new Map<string, string>()

function storageGet(name: 'localStorage' | 'sessionStorage', key: string): string | null {
  try { return window[name].getItem(key) } catch { return null }
}
function storageSet(name: 'localStorage' | 'sessionStorage', key: string, value: string): boolean {
  try { window[name].setItem(key, value); return true } catch { return false }
}
function storageRemove(name: 'localStorage' | 'sessionStorage', key: string) {
  try { window[name].removeItem(key) } catch { /* optional cleanup */ }
}

function readStore(store: string): Record<string, string> {
  const raw = storageGet('localStorage', store) ?? storageGet('sessionStorage', store) ?? memoryStores.get(store)
  try { return JSON.parse(raw ?? '{}') as Record<string, string> } catch { return {} }
}

function writeStore(store: string, value: Record<string, string>) {
  const raw = JSON.stringify(value)
  memoryStores.set(store, raw)
  if (storageSet('localStorage', store, raw)) return
  storageSet('sessionStorage', store, raw)
}

/** Личный код участника, хранится локально по событию. */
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
  return storageGet('localStorage', TOKEN_STORE) ?? storageGet('sessionStorage', TOKEN_STORE) ?? memoryStores.get(TOKEN_STORE) ?? ''
}

export function setAdminToken(token: string) {
  memoryStores.set(TOKEN_STORE, token)
  if (storageSet('localStorage', TOKEN_STORE, token)) return
  storageSet('sessionStorage', TOKEN_STORE, token)
}

export function clearAdminToken() {
  memoryStores.delete(TOKEN_STORE)
  storageRemove('localStorage', TOKEN_STORE)
  storageRemove('sessionStorage', TOKEN_STORE)
}

export function invitationUrl(invite: string) {
  return `${location.origin}/join/${invite}`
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

export function getPendingJoin(invite: string): { eventId: string; key: string } | null {
  const raw = storageGet('localStorage', PENDING_STORE) ?? storageGet('sessionStorage', PENDING_STORE) ?? memoryStores.get(PENDING_STORE)
  try {
    const stored = JSON.parse(raw ?? '{}') as Record<string, { eventId: string; key: string }>
    return stored[invite] ?? null
  } catch { return null }
}

export function setPendingJoin(invite: string, eventId: string, key: string) {
  const stored = readPendingStore()
  stored[invite] = { eventId, key }
  writePendingStore(stored)
}

export function removePendingJoin(invite: string) {
  const stored = readPendingStore()
  delete stored[invite]
  writePendingStore(stored)
}

const JOIN_REQUEST_STORE = 'secret-santa-join-requests-v1'
const JOIN_ATTEMPT_STORE = 'secret-santa-join-attempts-v1'
export type JoinAttempt = { requestId: string; name: string; wishes: Wish[] }
function readPendingStore(): Record<string, { eventId: string; key: string }> {
  const raw = storageGet('localStorage', PENDING_STORE) ?? storageGet('sessionStorage', PENDING_STORE) ?? memoryStores.get(PENDING_STORE)
  try { return JSON.parse(raw ?? '{}') as Record<string, { eventId: string; key: string }> } catch { return {} }
}
function writePendingStore(value: Record<string, { eventId: string; key: string }>) {
  const raw = JSON.stringify(value)
  memoryStores.set(PENDING_STORE, raw)
  if (storageSet('localStorage', PENDING_STORE, raw)) return
  storageSet('sessionStorage', PENDING_STORE, raw)
}
export function getJoinRequestId(invite: string): string {
  const raw = storageGet('localStorage', JOIN_REQUEST_STORE) ?? storageGet('sessionStorage', JOIN_REQUEST_STORE) ?? memoryStores.get(JOIN_REQUEST_STORE)
  let requests: Record<string, string> = {}
  try { requests = JSON.parse(raw ?? '{}') as Record<string, string> } catch { /* reset corrupted storage */ }
  if (!requests[invite]) {
    requests[invite] = crypto.randomUUID()
    const serialized = JSON.stringify(requests)
    memoryStores.set(JOIN_REQUEST_STORE, serialized)
    if (!storageSet('localStorage', JOIN_REQUEST_STORE, serialized)) storageSet('sessionStorage', JOIN_REQUEST_STORE, serialized)
  }
  return requests[invite]
}
export function clearJoinRequestId(invite: string) {
  const raw = storageGet('localStorage', JOIN_REQUEST_STORE) ?? storageGet('sessionStorage', JOIN_REQUEST_STORE) ?? memoryStores.get(JOIN_REQUEST_STORE)
  let requests: Record<string, string> = {}
  try { requests = JSON.parse(raw ?? '{}') as Record<string, string> } catch { /* reset corrupted storage */ }
  delete requests[invite]
  const serialized = JSON.stringify(requests)
  memoryStores.set(JOIN_REQUEST_STORE, serialized)
  if (storageSet('localStorage', JOIN_REQUEST_STORE, serialized)) return
  storageSet('sessionStorage', JOIN_REQUEST_STORE, serialized)
}

export function getJoinAttempt(invite: string): JoinAttempt | null {
  const raw = storageGet('localStorage', JOIN_ATTEMPT_STORE) ?? storageGet('sessionStorage', JOIN_ATTEMPT_STORE) ?? memoryStores.get(JOIN_ATTEMPT_STORE)
  try {
    const stored = JSON.parse(raw ?? '{}') as Record<string, JoinAttempt>
    return stored[invite] ?? null
  } catch { return null }
}
export function setJoinAttempt(invite: string, attempt: JoinAttempt) {
  const raw = storageGet('localStorage', JOIN_ATTEMPT_STORE) ?? storageGet('sessionStorage', JOIN_ATTEMPT_STORE) ?? memoryStores.get(JOIN_ATTEMPT_STORE)
  let stored: Record<string, JoinAttempt> = {}
  try { stored = JSON.parse(raw ?? '{}') as Record<string, JoinAttempt> } catch { /* reset corrupted storage */ }
  stored[invite] = attempt
  const serialized = JSON.stringify(stored)
  memoryStores.set(JOIN_ATTEMPT_STORE, serialized)
  if (storageSet('localStorage', JOIN_ATTEMPT_STORE, serialized)) return
  storageSet('sessionStorage', JOIN_ATTEMPT_STORE, serialized)
}
export function clearJoinAttempt(invite: string) {
  const raw = storageGet('localStorage', JOIN_ATTEMPT_STORE) ?? storageGet('sessionStorage', JOIN_ATTEMPT_STORE) ?? memoryStores.get(JOIN_ATTEMPT_STORE)
  let stored: Record<string, JoinAttempt> = {}
  try { stored = JSON.parse(raw ?? '{}') as Record<string, JoinAttempt> } catch { /* reset corrupted storage */ }
  delete stored[invite]
  const serialized = JSON.stringify(stored)
  memoryStores.set(JOIN_ATTEMPT_STORE, serialized)
  if (storageSet('localStorage', JOIN_ATTEMPT_STORE, serialized)) return
  storageSet('sessionStorage', JOIN_ATTEMPT_STORE, serialized)
}
