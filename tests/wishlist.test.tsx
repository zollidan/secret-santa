// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import Wishlist, { WishList } from '../src/Wishlist'
import { wishesFromText } from '../src/wishText'
import type { Wish } from '../convex/santa'

afterEach(cleanup)

const wish = (partial: Partial<Wish>): Wish => ({ id: partial.id ?? 'w', name: '', description: '', url: '', image: '', ...partial })

describe('wishesFromText', () => {
  it('returns an empty list when both fields are empty', () => {
    expect(wishesFromText('', '  \n \n ')).toEqual([])
  })

  it('maps each wishlist line to a wish name and each link line to a wish url', () => {
    const result = wishesFromText('Кружка\nНоски', 'https://shop.example/item/1')
    expect(result.map(item => item.name)).toEqual(['Кружка', 'Носки', ''])
    expect(result[2].url).toBe('https://shop.example/item/1')
    expect(result.every(item => item.id)).toBe(true)
  })

  it('drops malformed links but keeps valid ones', () => {
    const result = wishesFromText('', 'not-a-link\nhttps://shop.example/a')
    expect(result).toHaveLength(1)
    expect(result[0].url).toBe('https://shop.example/a')
  })

  it('keeps ids of unchanged entries so edits stay stable', () => {
    const previous = [wish({ id: 'old-1', name: 'Кружка', url: 'https://shop.example/1' })]
    const result = wishesFromText('Кружка', 'https://shop.example/1', previous)
    expect(result.map(item => item.id)).toEqual(['old-1', 'old-1'])
  })
})

function Harness({ onFinish, budget }: { onFinish: (value: Wish[]) => void; budget?: number }) {
  const [wishes, setWishes] = useState<Wish[]>([])
  return <Wishlist wishes={wishes} onChange={value => { setWishes(value); return true }} onFinish={onFinish} mode="join" budget={budget} />
}

describe('Wishlist editor', () => {
  it('finishes registration with both fields empty', async () => {
    const onFinish = vi.fn()
    render(<Harness onFinish={onFinish} budget={3000} />)
    await userEvent.click(screen.getByRole('button', { name: /Завершить регистрацию/ }))
    expect(onFinish).toHaveBeenCalledWith([])
  })

  it('shows a budget note consistent with the event budget', () => {
    render(<Harness onFinish={vi.fn()} budget={3000} />)
    const note = screen.getByText(/Примерная сумма подарка/)
    expect(note.textContent).toMatch(/1\s*500\s*–\s*3\s*000\s*₽/)
  })

  it('rejects malformed links without finishing', async () => {
    const onFinish = vi.fn()
    render(<Harness onFinish={onFinish} />)
    await userEvent.type(screen.getByLabelText(/Ссылки на товары/), 'sanya.example/gift')
    await userEvent.click(screen.getByRole('button', { name: /Завершить регистрацию/ }))
    expect(onFinish).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeTruthy()
  })

  it('passes parsed wishes on finish', async () => {
    const onFinish = vi.fn()
    render(<Harness onFinish={onFinish} />)
    await userEvent.type(screen.getByLabelText(/Список желаний/), 'Кружка для какао')
    await userEvent.type(screen.getByLabelText(/Ссылки на товары/), 'https://shop.example/item/7')
    await userEvent.click(screen.getByRole('button', { name: /Завершить регистрацию/ }))
    const sent = onFinish.mock.calls[0][0] as Wish[]
    expect(sent.map(item => item.name)).toEqual(['Кружка для какао', ''])
    expect(sent[1].url).toBe('https://shop.example/item/7')
  })
})

describe('WishList recipient view', () => {
  it('labels link-only wishes with the shop host', () => {
    render(<WishList wishes={[wish({ url: 'https://shop.example/item/1' })]} />)
    expect(screen.getByRole('heading', { name: 'shop.example' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Открыть товар/ })).toBeTruthy()
  })
})