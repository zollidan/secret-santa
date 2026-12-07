// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'

vi.mock('../src/api', async importOriginal => {
  const original = await importOriginal<typeof import('../src/api')>()
  return { ...original, convex: null }
})

import * as appApi from '../src/api'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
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
