// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getJoinAttempt, getParticipantKey, getPendingJoin, setJoinAttempt, setParticipantKey, setPendingJoin } from '../src/api'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('credential storage fallback', () => {
  it('keeps participant and pending credentials when both browser stores reject writes', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    setParticipantKey('fallback-event', 'PRIVATE-CODE')
    setPendingJoin('fallback-invite', 'fallback-event', 'PENDING-CODE')
    setJoinAttempt('fallback-invite', { requestId: '0123456789abcdef0123456789abcdef', name: 'Саша', wishes: [] })
    expect(getParticipantKey('fallback-event')).toBe('PRIVATE-CODE')
    expect(getPendingJoin('fallback-invite')).toEqual({ eventId: 'fallback-event', key: 'PENDING-CODE' })
    expect(getJoinAttempt('fallback-invite')).toMatchObject({ name: 'Саша', requestId: '0123456789abcdef0123456789abcdef' })
  })

  it('uses memory when browser storage accessors themselves throw', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError') })
    setParticipantKey('getter-event', 'GETTER-CODE')
    expect(getParticipantKey('getter-event')).toBe('GETTER-CODE')
  })
})
