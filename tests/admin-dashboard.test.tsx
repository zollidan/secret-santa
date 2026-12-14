// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { DashboardHost } from '../src/AdminScenes'

const mocks = vi.hoisted(() => ({ query: vi.fn() }))
vi.mock('convex/react', async importOriginal => ({
  ...await importOriginal<typeof import('convex/react')>(),
  useMutation: () => vi.fn(),
  useQuery: (...args: unknown[]) => mocks.query(...args),
  usePaginatedQuery: (query: unknown, args: Record<string, unknown>) => ({
    results: 'eventId' in args ? [] : mocks.query(query, args), status: 'Exhausted', loadMore: vi.fn(),
  }),
}))

afterEach(() => {
  cleanup()
  mocks.query.mockReset()
})

it('keeps the dashboard and its form mounted as the clock advances', () => {
  const now = Date.now()
  const event = {
    id: 'event-1', invite: 'invite', name: 'Зимний обмен', rules: 'Правила',
    status: 'REGISTRATION', budget: 2000, deadline: now + 60_000,
    exchange: now + 120_000, capacity: 10, peopleCount: 0,
  }
  const detail = { event, people: [], exclusions: [], pairs: [], progress: { revealed: 0, ready: 0 } }
  mocks.query.mockImplementation((_query, args) => 'eventId' in args ? detail : [{ id: event.id, name: event.name }])

  const view = (time: number) => <MemoryRouter><DashboardHost token="token" eventId={event.id} now={time} /></MemoryRouter>
  const { rerender } = render(view(now))
  expect(screen.getByRole('link', { name: 'Создать событие' }).getAttribute('href')).toBe('/admin/new')
  fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
  const name = screen.getByLabelText('Название события') as HTMLInputElement
  fireEvent.change(name, { target: { value: 'Несохранённое название' } })
  const queryTime = mocks.query.mock.calls.find(([, args]) => 'eventId' in args)?.[1].now

  rerender(view(now + 1000))
  expect((screen.getByLabelText('Название события') as HTMLInputElement).value).toBe('Несохранённое название')
  expect(mocks.query.mock.calls.filter(([, args]) => 'eventId' in args).every(([, args]) => args.now === queryTime)).toBe(true)
  rerender(view(now + 60_001))
  expect(screen.getByText('Регистрация закрыта')).toBeTruthy()
})
