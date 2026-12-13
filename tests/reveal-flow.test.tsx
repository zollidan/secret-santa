// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getFunctionName } from 'convex/server'
import { MemoryRouter } from 'react-router-dom'
import App from '../src/App'
import { Waiting } from '../src/ParticipantScenes'
import * as appApi from '../src/api'
import type { PublicEventInfo } from '../convex/santa'

const mocks = vi.hoisted(() => ({ query: vi.fn(), reveal: vi.fn(), noop: vi.fn() }))

vi.mock('convex/react', async importOriginal => ({
  ...await importOriginal<typeof import('convex/react')>(),
  useMutation: (fn: unknown) => (getFunctionName(fn as never) === 'events:reveal' ? mocks.reveal : mocks.noop),
  useQuery: (...args: unknown[]) => mocks.query(...args),
}))
vi.mock('../src/api', async importOriginal => ({
  ...await importOriginal<typeof import('../src/api')>(),
  convex: null,
}))

const event: PublicEventInfo = {
  id: 'event-1', invite: 'winter-2026', name: 'Тайный обмен', rules: 'Правила обмена',
  budget: 3000, deadline: Date.now() + 86_400_000, exchange: Date.now() + 172_800_000,
  capacity: 12, peopleCount: 5, status: 'DRAWN',
}

const person = { id: 'p1', name: 'Анна', status: 'JOINED' as const, wishes: [], notifications: false }

beforeEach(() => {
  vi.spyOn(appApi, 'convex', 'get').mockReturnValue({} as never)
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  HTMLCanvasElement.prototype.getContext = (() => null) as never
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  mocks.query.mockReset()
  mocks.reveal.mockReset()
  mocks.noop.mockReset()
  localStorage.clear()
})

it('keeps the revealed name on screen after the server marks it revealed', () => {
  vi.useFakeTimers()
  let status = 'JOINED'
  mocks.query.mockImplementation(() => ({
    kind: 'ok', event,
    person: { ...person, status },
    recipient: { name: 'Борис', wishes: [] },
  }))
  mocks.reveal.mockImplementation(() => { status = 'RECIPIENT_REVEALED' })
  localStorage.setItem('secret-santa-keys-v1', JSON.stringify({ 'event-1': 'santa-key' }))
  window.history.replaceState({}, '', '/play/event-1')
  render(<App />)

  fireEvent.click(screen.getByRole('button', { name: 'Открыть подарок' }))

  expect(mocks.reveal).toHaveBeenCalledTimes(1)

  // Сервер прислал обновлённое состояние (person.status !== 'JOINED') — как это
  // делает Convex-подписка: PlayArea перерисовывается по тикам часов.
  act(() => vi.advanceTimersByTime(1000))

  expect(document.querySelector('.reveal-result')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Открыть карточку' })).toBeTruthy()

  fireEvent.click(screen.getByRole('button', { name: 'Открыть карточку' }))
  expect(screen.getByRole('heading', { name: 'Твоя миссия' })).toBeTruthy()
})

it('Waiting shows the personal recovery link with the real participant key', () => {
  render(<MemoryRouter><Waiting event={event} person={person} now={Date.now()} participantKey="santa-key-42" setNotifications={() => {}} /></MemoryRouter>)
  expect(screen.getByDisplayValue(/\/recover\?key=/).getAttribute('value')).toContain('key=santa-key-42')
})