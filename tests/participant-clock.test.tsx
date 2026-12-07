// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import * as appApi from '../src/api'

const mocks = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('convex/react', async importOriginal => ({
  ...await importOriginal<typeof import('convex/react')>(),
  useMutation: () => vi.fn(),
  useQuery: (...args: unknown[]) => mocks.query(...args),
}))
vi.mock('../src/api', async importOriginal => ({
  ...await importOriginal<typeof import('../src/api')>(),
  convex: null,
}))
vi.mock('../src/Onboarding', () => ({
  default: () => <label>Имя участника<input /></label>,
}))
vi.mock('../src/ParticipantScenes', () => ({
  Waiting: ({ event }: { event: { status: string } }) => <p>Ожидание: {event.status}</p>,
  Complete: () => <p>Завершено</p>,
  Mission: () => <p>Миссия</p>,
  MissingAssignment: () => <p>Нет назначения</p>,
  Reveal: () => <p>Получатель</p>,
}))

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(appApi, 'convex', 'get').mockReturnValue({} as never)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  mocks.query.mockReset()
  localStorage.clear()
})

it('preserves invitation form state across clock ticks and closes at the deadline', () => {
  const deadline = Date.now() + 3000
  mocks.query.mockReturnValue({ kind: 'ok', event: { id: 'event-1', deadline } })
  window.history.replaceState({}, '', '/join/invite')
  render(<App />)
  fireEvent.change(screen.getByLabelText('Имя участника'), { target: { value: 'Анна' } })
  const initialTime = mocks.query.mock.calls[0][1].now
  act(() => vi.advanceTimersByTime(2000))
  expect((screen.getByLabelText('Имя участника') as HTMLInputElement).value).toBe('Анна')
  expect(mocks.query.mock.calls.every(([, args]) => args.now === initialTime)).toBe(true)
  act(() => vi.advanceTimersByTime(1000))
  expect(screen.getByRole('heading', { name: 'Регистрация закрыта' })).toBeTruthy()
})

it('keeps participant subscription stable and updates the deadline status', () => {
  const deadline = Date.now() + 2000
  mocks.query.mockReturnValue({
    kind: 'ok', event: { id: 'event-1', status: 'REGISTRATION', deadline },
    person: { name: 'Анна' }, recipient: null,
  })
  localStorage.setItem('secret-santa-keys-v1', JSON.stringify({ 'event-1': 'key' }))
  window.history.replaceState({}, '', '/play/event-1')
  render(<App />)
  expect(screen.getByText('Ожидание: REGISTRATION')).toBeTruthy()
  const initialTime = mocks.query.mock.calls[0][1].now
  act(() => vi.advanceTimersByTime(2000))
  expect(screen.getByText('Ожидание: LOCKED')).toBeTruthy()
  expect(mocks.query.mock.calls.every(([, args]) => args.now === initialTime)).toBe(true)
})
