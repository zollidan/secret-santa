/**
 * Интеграционные тесты participant-потока на convex-test (in-memory backend).
 * Пункты 2 и 3 спецификации: флоу с счётчиком, жеребьёвка по дедлайну,
 * работа функций после определения Санты, приватность, восстановление.
 */
import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import { validateAssignment } from './santa'
import { createTest, seedEvent, DAY, type TestApp } from './testHelpers.test-helper'

async function pairsOf(t: TestApp, eventId: string) {
  return t.run(ctx =>
    ctx.db.query('pairs').withIndex('by_event', q => q.eq('eventId', eventId as never)).take(100),
  )
}

async function assignmentsOf(t: TestApp, eventId: string) {
  const pairs = await pairsOf(t, eventId)
  const assignments: Record<string, string> = {}
  for (const pair of pairs) assignments[pair.giverId] = pair.receiverId
  return assignments
}

/** Все правила беспорядка проверяются на реальных парах из базы. */
async function expectValidDraw(t: TestApp, eventId: string) {
  const people = await t.run(ctx =>
    ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', eventId as never)).take(100),
  )
  const assignments = await assignmentsOf(t, eventId)
  const violations = validateAssignment(
    people.map(person => ({ id: person._id })),
    assignments,
  )
  expect(violations).toEqual([])
  return assignments
}

async function eventStatusOf(t: TestApp, eventId: string) {
  const event = await t.run(ctx => ctx.db.get('events', eventId as never))
  return event?.status
}

describe('приглашение и регистрация', () => {
  it('открытое событие видно по коду, но без данных участников', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t, { people: 2 })
    const result = await t.query(api.events.getByInvite, { invite, now: Date.now() })
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(Object.keys(result).sort()).toEqual(['event', 'kind'])
    expect(Object.keys(result.event).sort()).toEqual(
      ['budget', 'capacity', 'deadline', 'exchange', 'id', 'invite', 'name', 'peopleCount', 'rules', 'status'].sort(),
    )
  })

  it('несуществующий код → invalid', async () => {
    const t = createTest()
    const result = await t.query(api.events.getByInvite, { invite: 'nope-nope-nope', now: Date.now() })
    expect(result).toEqual({ kind: 'unavailable', reason: 'invalid' })
  })

  it('заполненность → full, регистрация блокируется', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t, { people: 2, capacity: 2 })
    expect(await t.query(api.events.getByInvite, { invite, now: Date.now() })).toEqual({
      kind: 'unavailable', reason: 'full',
    })
    expect(await t.mutation(api.events.join, { invite, name: 'Третий', wishes: [], now: Date.now(), requestId: crypto.randomUUID() })).toEqual({
      ok: false, reason: 'full',
    })
  })

  it('прошедший дедлайн → closed', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t, { deadlineIn: -DAY })
    expect(await t.query(api.events.getByInvite, { invite, now: Date.now() })).toEqual({
      kind: 'unavailable', reason: 'closed',
    })
    expect(await t.mutation(api.events.join, { invite, name: 'Опоздавший', wishes: [], now: Date.now(), requestId: crypto.randomUUID() })).toEqual({
      ok: false, reason: 'closed',
    })
  })

  it('пустое имя отклоняется', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t)
    expect(await t.mutation(api.events.join, { invite, name: '   ', wishes: [], now: Date.now(), requestId: crypto.randomUUID() })).toEqual({
      ok: false, reason: 'invalid',
    })
  })

  it('регистрация закрывается после жеребьёвки', async () => {
    const t = createTest()
    const { token, eventId, invite } = await seedEvent(t, { people: 2 })
    await t.mutation(api.admin.draw, { token, eventId })
    expect(await t.query(api.events.getByInvite, { invite, now: Date.now() })).toEqual({
      kind: 'unavailable', reason: 'closed',
    })
  })
})

describe('флоу: счётчик закончился → жеребьёвка', () => {
  it('когда дедлайн прошёл, жеребьёвка запускается автоматически', async () => {
    const t = createTest()
    const { eventId } = await seedEvent(t, { people: 4, deadlineIn: -1000 })
    const report = await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    expect(report.drawn).toBe(1)
    expect(await eventStatusOf(t, eventId)).toBe('DRAWN')
    await expectValidDraw(t, eventId)
  })

  it('N = 1: жеребьёвка невозможна, событие остаётся закрытым с ошибкой', async () => {
    const t = createTest()
    const { eventId } = await seedEvent(t, { people: 1, deadlineIn: -1000 })
    await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    expect(await eventStatusOf(t, eventId)).toBe('LOCKED')
    expect(await pairsOf(t, eventId)).toHaveLength(0)
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.drawError).toBe('too-few')
  })

  it('N = 2: участники дарят друг другу', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 2, deadlineIn: -1000 })
    await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    const people = await t.run(ctx =>
      ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', eventId as never)).take(10),
    )
    const assignments = await assignmentsOf(t, eventId)
    expect(Object.keys(assignments)).toHaveLength(2)
    const [a, b] = people.map(person => person._id)
    expect(assignments[a]).toBe(b)
    expect(assignments[b]).toBe(a)
    expect(keys).toHaveLength(2)
  })

  it('до дедлайна жеребьёвка не запускается', async () => {
    const t = createTest()
    const { eventId } = await seedEvent(t, { people: 3 })
    const report = await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    expect(report.drawn).toBe(0)
    expect(await eventStatusOf(t, eventId)).toBe('REGISTRATION')
    expect(await pairsOf(t, eventId)).toHaveLength(0)
  })

  it('раньше закрытая регистрация ждёт своего дедлайна', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 3 })
    await t.mutation(api.admin.closeRegistration, { token, eventId })
    expect(await eventStatusOf(t, eventId)).toBe('LOCKED')
    await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    expect(await pairsOf(t, eventId)).toHaveLength(0)
    await t.mutation(internal.events.processDeadlines, { now: Date.now() + 4 * DAY })
    expect(await eventStatusOf(t, eventId)).toBe('DRAWN')
    await expectValidDraw(t, eventId)
  })

  it('повторная обработка не пересчитывает пары (неизменяемость)', async () => {
    const t = createTest()
    const { eventId } = await seedEvent(t, { people: 4, deadlineIn: -1000 })
    await t.mutation(internal.events.processDeadlines, { now: Date.now() })
    const first = await assignmentsOf(t, eventId)
    await t.mutation(internal.events.processDeadlines, { now: Date.now() + 1000 })
    expect(await assignmentsOf(t, eventId)).toEqual(first)
  })
})

describe('функции работают, когда Санта определён', () => {
  it('участник видит имя и вишлист своего получателя', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 3 })
    await t.mutation(api.events.updateWishes, {
      eventId, key: keys[1],
      wishes: [{ id: 'w1', name: 'Какао', description: 'С маршмеллоу', url: '', image: '' }],
    })
    await t.mutation(api.admin.draw, { token, eventId })

    const assignments = await assignmentsOf(t, eventId)
    const people = await t.run(ctx =>
      ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', eventId as never)).take(10),
    )
    const giver = await t.run(ctx =>
      ctx.db.query('participants').withIndex('by_key', q => q.eq('key', keys[0])).unique(),
    )
    expect(giver).not.toBeNull()
    const receiverId = giver ? assignments[giver._id] : undefined
    const receiver = people.find(person => person._id === receiverId)

    const state = await t.query(api.events.myState, { eventId, key: keys[0], now: Date.now() })
    expect(state.kind).toBe('ok')
    if (state.kind !== 'ok') return
    expect(state.recipient).not.toBeNull()
    expect(state.recipient?.name).toBe(receiver?.name)
    expect(state.recipient?.wishes).toEqual(receiver?.wishes)
    expect(state.recipient?.name).not.toBe(state.person.name)
  })

  it('reveal возвращает получателя и помечает его открытым', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 3 })
    await t.mutation(api.admin.draw, { token, eventId })
    const first = await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    expect(first.recipient.name).toBeTruthy()

    const state = await t.query(api.events.myState, { eventId, key: keys[0], now: Date.now() })
    expect(state.kind === 'ok' && state.person.status).toBe('RECIPIENT_REVEALED')
  })

  it('повторное раскрытие возвращает ту же пару из базы, а не новую', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 4 })
    await t.mutation(api.admin.draw, { token, eventId })
    const before = await assignmentsOf(t, eventId)
    const first = await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    const second = await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) return
    expect(second.recipient).toEqual(first.recipient)
    expect(await assignmentsOf(t, eventId)).toEqual(before)
  })

  it('reveal до жеребьёвки невозможен', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 2 })
    expect(await t.mutation(api.events.reveal, { eventId, key: keys[0] })).toEqual({ ok: false, reason: 'not-drawn' })
  })

  it('reveal с чужим ключом отклоняется', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 2 })
    await t.mutation(api.admin.draw, { token, eventId })
    expect(await t.mutation(api.events.reveal, { eventId, key: 'santa-chuzhoi-klic' })).toEqual({
      ok: false, reason: 'invalid',
    })
  })

  it('отметка «подарок готов» переключается', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 2 })
    await t.mutation(api.admin.draw, { token, eventId })
    await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    expect(await t.mutation(api.events.setReady, { eventId, key: keys[0] })).toEqual({ ok: true, status: 'GIFT_READY' })
    expect(await t.mutation(api.events.setReady, { eventId, key: keys[0] })).toEqual({ ok: true, status: 'RECIPIENT_REVEALED' })
  })

  it('напоминания и вишлист обновляются', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 1 })
    expect(await t.mutation(api.events.setNotifications, { eventId, key: keys[0], enabled: true })).toEqual({ ok: true })
    await t.mutation(api.events.updateWishes, {
      eventId, key: keys[0],
      wishes: [{ id: 'w1', name: 'Носки', description: '', url: '', image: '' }],
    })
    const state = await t.query(api.events.myState, { eventId, key: keys[0], now: Date.now() })
    expect(state.kind === 'ok' && state.person.notifications).toBe(true)
    expect(state.kind === 'ok' && state.person.wishes).toHaveLength(1)
  })

  it('завершение события: все функции продолжают отдавать те же данные', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 3 })
    await t.mutation(api.admin.draw, { token, eventId })
    await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    expect(await t.mutation(api.admin.complete, { token, eventId })).toEqual({ ok: true })

    const state = await t.query(api.events.myState, { eventId, key: keys[0], now: Date.now() })
    expect(state.kind === 'ok' && state.event.status).toBe('COMPLETED')
    const reveal = await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    expect(reveal.ok).toBe(true)
  })
})

describe('приватность данных', () => {
  it('myState не раскрывает чужие пары и то, кто дарит участнику', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 4 })
    await t.mutation(api.admin.draw, { token, eventId })
    for (const key of keys) {
      const state = await t.query(api.events.myState, { eventId, key, now: Date.now() })
      expect(state.kind).toBe('ok')
      if (state.kind !== 'ok') continue
      // Только свои данные: никакого списка пар, никто не знает своего дарителя.
      expect(Object.keys(state).sort()).toEqual(['event', 'kind', 'person', 'recipient'])
      expect(Object.keys(state.person).sort()).toEqual(['id', 'name', 'notifications', 'status', 'wishes'])
      expect(state.recipient?.name).not.toBe(state.person.name)
    }
  })

  it('getByInvite не содержит имён и ключей участников', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t, { people: 3 })
    const result = await t.query(api.events.getByInvite, { invite, now: Date.now() })
    expect(result.kind).toBe('ok')
    if (result.kind !== 'ok') return
    expect(JSON.stringify(result)).not.toContain('Участник')
    expect(JSON.stringify(result)).not.toContain('santa-')
  })

  it('ключ из другого события не работает', async () => {
    const t = createTest()
    const first = await seedEvent(t, { people: 1 })
    const second = await seedEvent(t, { people: 1 })
    expect(await t.query(api.events.myState, {
      eventId: second.eventId, key: first.keys[0], now: Date.now(),
    })).toEqual({ kind: 'invalid' })
  })

  it('админ-запросы без валидного токена запрещены', async () => {
    const t = createTest()
    const { eventId } = await seedEvent(t)
    await expect(t.query(api.admin.listEvents, { token: 'wrong-token', paginationOpts: { numItems: 25, cursor: null } })).rejects.toThrow('unauthorized')
    await expect(t.query(api.admin.eventDetail, { token: 'wrong-token', eventId, now: Date.now() })).rejects.toThrow('unauthorized')
  })
})

describe('восстановление доступа', () => {
  it('личный ключ возвращает в игру', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 2 })
    const found = await t.mutation(api.events.recover, { key: keys[0], now: Date.now() })
    expect(found.ok).toBe(true)
    if (!found.ok) return
    expect(found.eventId).toBe(eventId)
    const state = await t.query(api.events.myState, { eventId: found.eventId, key: found.key, now: Date.now() })
    expect(state.kind).toBe('ok')
  })

  it('личный код допускает регистр и пробелы между группами', async () => {
    const t = createTest()
    const { keys, eventId } = await seedEvent(t, { people: 1 })
    const variant = keys[0].toLowerCase().replaceAll('-', ' ')
    const found = await t.mutation(api.events.recover, { key: variant, now: Date.now() })
    expect(found).toMatchObject({ ok: true, eventId })
  })

  it('принимает сохранённые коды прежнего формата', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 1 })
    const person = await t.run(ctx => ctx.db.query('participants').withIndex('by_key', q => q.eq('key', keys[0])).unique())
    await t.run(ctx => ctx.db.patch(person!._id, { key: 'santa-legacycode01' }))
    expect(await t.mutation(api.events.recover, { key: 'SANTA-LEGACYCODE01', now: Date.now() })).toMatchObject({ ok: true, eventId })
  })

  it('просроченный личный код не авторизует состояние участника', async () => {
    const t = createTest()
    const { eventId, keys } = await seedEvent(t, { people: 1 })
    const person = await t.run(ctx => ctx.db.query('participants').withIndex('by_key', q => q.eq('key', keys[0])).unique())
    await t.run(ctx => ctx.db.patch(person!._id, { expires: Date.now() - 1, expired: undefined }))
    await t.mutation(internal.events.processExpirations, { now: Date.now() })
    expect(await t.query(api.events.myState, { eventId, key: keys[0], now: Date.now() - 181 * DAY })).toEqual({ kind: 'invalid' })
  })

  it('повтор join с тем же случайным requestId возвращает только свой исходный ключ', async () => {
    const t = createTest()
    const { invite } = await seedEvent(t, { capacity: 2 })
    const requestId = crypto.randomUUID()
    const first = await t.mutation(api.events.join, { invite, name: 'Победитель', wishes: [], now: Date.now(), requestId })
    const competitor = await t.mutation(api.events.join, { invite, name: 'Последнее место', wishes: [], now: Date.now(), requestId: crypto.randomUUID() })
    expect(competitor.ok).toBe(true)
    const second = await t.mutation(api.events.join, { invite, name: 'Победитель', wishes: [], now: Date.now(), requestId })
    expect(second).toEqual(first)
    const event = await t.run(ctx => ctx.db.query('events').withIndex('by_invite', q => q.eq('invite', invite)).unique())
    expect(event?.peopleCount).toBe(2)
    expect(await t.run(ctx => ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', event!._id)).take(10))).toHaveLength(2)
  })

  it('неизвестный и пустой ключи → invalid', async () => {
    const t = createTest()
    expect(await t.mutation(api.events.recover, { key: 'santa-net-takogo', now: Date.now() })).toEqual({ ok: false, reason: 'invalid' })
    expect(await t.mutation(api.events.recover, { key: '', now: Date.now() })).toEqual({ ok: false, reason: 'invalid' })
  })

  it('просроченный ключ → expired', async () => {
    const t = createTest()
    const { keys } = await seedEvent(t, { people: 1 })
    const participant = await t.run(ctx =>
      ctx.db.query('participants').withIndex('by_key', q => q.eq('key', keys[0])).unique(),
    )
    expect(participant).not.toBeNull()
    await t.run(ctx => ctx.db.patch(participant!._id, { expires: Date.now() - 1 }))
    expect(await t.mutation(api.events.recover, { key: keys[0], now: Date.now() })).toEqual({ ok: false, reason: 'expired' })
  })
})
