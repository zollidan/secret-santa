// @vitest-environment jsdom
import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

vi.mock('convex/react', () => ({
  useMutation: () => async () => ({ ok: true, token: 'fresh-token' }),
}))

import { AdminGate } from '../src/AdminScenes'

function TokenChild({ token }: { token: string }) {
  if (token === 'expired-token') throw new Error('expired token')
  return <p>Dashboard token: {token}</p>
}

function Host() {
  const [token, setToken] = useState('expired-token')
  return <AdminGate onLogin={setToken}><TokenChild token={token} /></AdminGate>
}

describe('AdminGate повторный вход', () => {
  it('обновляет токен в родителе до повторного монтирования dashboard', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    render(<MemoryRouter><Host /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('Пароль организатора'), { target: { value: 'password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(await screen.findByText('Dashboard token: fresh-token')).toBeTruthy()
  })
})
