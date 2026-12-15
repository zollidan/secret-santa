// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'

const mocks = vi.hoisted(() => ({ paginatedQuery: vi.fn() }))
vi.mock('convex/react', async importOriginal => ({
  ...await importOriginal<typeof import('convex/react')>(),
  usePaginatedQuery: mocks.paginatedQuery,
  useQuery: () => undefined,
}))

vi.mock('../src/api', async importOriginal => {
  const original = await importOriginal<typeof import('../src/api')>()
  return { ...original, convex: null }
})

import * as appApi from '../src/api'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  mocks.paginatedQuery.mockReset()
  localStorage.clear()
})

describe('application startup', () => {
  it('shows setup instructions inside the router when the backend is not configured', () => {
    window.history.replaceState({}, '', '/admin')
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Нужен бэкенд' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Secret\s*Santa/i }).getAttribute('href')).toBe('/')
  })

  it.each([
    ['/', 'Тайный Санта'],
    ['/admin', 'Вход для организатора'],
    ['/not-a-route', 'Ссылка не найдена'],
    ['/join', 'Ссылка не найдена'],
    ['/admin/new/extra', 'Ссылка не найдена'],
  ])('renders %s with backend configuration', (path, heading) => {
    vi.spyOn(appApi, 'convex', 'get').mockReturnValue({} as never)
    window.history.replaceState({}, '', path)
    render(<App />)
    expect(screen.getByRole('heading', { name: heading })).toBeTruthy()
  })
})

describe('admin event navigation', () => {
  const loadMore = vi.fn()
  const event = {
    id: 'existing-event', invite: 'invite', name: 'Зимний обмен', status: 'REGISTRATION',
    exchange: Date.now() + 120_000, peopleCount: 0, capacity: 10,
  }

  it('can return from the creation form to an existing event after the list loads', () => {
    vi.spyOn(appApi, 'convex', 'get').mockReturnValue({} as never)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    appApi.setAdminToken('token')
    window.history.replaceState({}, '', '/admin/new')
    mocks.paginatedQuery.mockReturnValue({ results: [], status: 'LoadingFirstPage', isLoading: true, loadMore })
    const { rerender } = render(<App />)
    fireEvent.click(screen.getByRole('link', { name: 'К обменам' }))
    expect(window.location.pathname).toBe('/admin')

    mocks.paginatedQuery.mockReturnValue({ results: [event], status: 'Exhausted', isLoading: false, loadMore })
    rerender(<App />)
    expect(window.location.pathname).toBe('/admin/events/existing-event')
  })

  it('waits for subsequent pages before concluding there are no events', () => {
    vi.spyOn(appApi, 'convex', 'get').mockReturnValue({} as never)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
    appApi.setAdminToken('token')
    window.history.replaceState({}, '', '/admin')
    mocks.paginatedQuery.mockReturnValue({ results: [], status: 'CanLoadMore', isLoading: false, loadMore })
    const { rerender } = render(<App />)
    expect(loadMore).toHaveBeenCalledWith(25)

    mocks.paginatedQuery.mockReturnValue({ results: [], status: 'LoadingMore', isLoading: true, loadMore })
    rerender(<App />)
    expect(window.location.pathname).toBe('/admin')

    mocks.paginatedQuery.mockReturnValue({ results: [], status: 'Exhausted', isLoading: false, loadMore })
    rerender(<App />)
    expect(window.location.pathname).toBe('/admin/new')
  })
})
