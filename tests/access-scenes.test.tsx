// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { UnavailableScene } from '../src/AccessScenes'
import { Complete } from '../src/ParticipantScenes'

describe('участнический доступ', () => {
  it('предлагает войти по личному коду, а не по ссылке или ключу', () => {
    render(<MemoryRouter><UnavailableScene reason="closed" /></MemoryRouter>)
    expect(screen.getByText(/войди по личному коду/)).toBeTruthy()
    expect(screen.queryByText(/личную ссылку или ключ/)).toBeNull()
  })

  it('показывает личный код после завершения обмена', () => {
    render(<MemoryRouter><Complete
      event={{ id: 'event_1', invite: 'invite', name: 'Зимний обмен', rules: '', budget: 2000, deadline: 1, exchange: 2, capacity: 4, peopleCount: 2, status: 'COMPLETED' }}
      person={{ id: 'person_1', name: 'Саша', status: 'GIFT_READY', notifications: false, wishes: [] }}
      participantKey="ABCDE-FGHIJ-KLMNP"
    /></MemoryRouter>)
    expect(screen.getByText('Мой личный код')).toBeTruthy()
    expect(screen.getByText('ABCDE-FGHIJ-KLMNP')).toBeTruthy()
  })
})
