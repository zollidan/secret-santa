/**
 * Интеграционные тесты админ-маршрута (пункт 4 спецификации):
 * скрытый маршрут без токена запрещён, организатор видит «кто кому выпал»,
 * управляет этапами и использует dev-симуляцию полного продакшн-процесса.
 */
import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { ADMIN_CODE, adminToken, createTest, seedEvent, type TestApp } from './testHelpers.test-helper'

async function peopleOf(t: TestApp, eventId: string) {
  return t.run(ctx =>
    ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', eventId as never)).take(100),
  )
}

describe('вход организатора', () => {
  it('неверный код отклоняется', async () => {
    const t = createTest()
    expect(await t.mutation(api.admin.login, { code: 'не-код' })).toEqual({ ok: false })
  })

  it('верный код выдаёт токен, сессия работает и закрывается', async () => {
    const t = createTest()
    await seedEvent(t)
    const login = await t.mutation(api.admin.login, { code: ADMIN_CODE })
    expect(login.ok).toBe(true)
    if (!login.ok) return
    const events = await t.query(api.admin.listEvents, { token: login.token })
    expect(events).toHaveLength(1)
    await t.mutation(api.admin.logout, { token: login.token })
    await expect(t.query(api.admin.listEvents, { token: login.token })).rejects.toThrow('unauthorized')
  })

  it('просроченный токен запрещён', async () => {
    const t = createTest()
    await seedEvent(t)
    await t.run(ctx => ctx.db.insert('adminTokens', { token: 'старый-токен', expiresAt: Date.now() - 1 }))
    await expect(t.query(api.admin.listEvents, { token: 'старый-токен' })).rejects.toThrow('unauthorized')
  })
})

describe('админ видит этап и то, кто кому выпал', () => {
  it('до жеребьёвки пар нет, виден список участников и настройки', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 3 })
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(detail).not.toBeNull()
    expect(detail?.event.status).toBe('REGISTRATION')
    expect(detail?.people).toHaveLength(3)
    expect(detail?.pairs).toHaveLength(0)
    expect(detail?.progress).toEqual({ revealed: 0, ready: 0 })
  })

  it('после жеребьёвки организатор видит каждую пару «даритель → получатель»', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 4 })
    await t.mutation(api.admin.draw, { token, eventId })
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(detail?.event.status).toBe('DRAWN')
    expect(detail?.pairs).toHaveLength(4)
    const people = await peopleOf(t, eventId)
    const nameOf = new Map(people.map(person => [person._id, person.name]))
    for (const pair of detail?.pairs ?? []) {
      expect(pair.giverName).toBe(nameOf.get(pair.giverId))
      expect(pair.receiverName).toBe(nameOf.get(pair.receiverId))
      expect(pair.giverId).not.toBe(pair.receiverId)
    }
    // Биекция на уровне админ-таблицы: каждый встречается ровно один раз.
    const givers = (detail?.pairs ?? []).map(pair => pair.giverId)
    const receivers = (detail?.pairs ?? []).map(pair => pair.receiverId)
    expect(new Set(givers).size).toBe(4)
    expect(new Set(receivers).size).toBe(4)
  })

  it('прогресс: раскрытые и готовые подарки считаются', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 3 })
    await t.mutation(api.admin.draw, { token, eventId })
    await t.mutation(api.events.reveal, { eventId, key: keys[0] })
    await t.mutation(api.events.setReady, { eventId, key: keys[0] })
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(detail?.progress).toEqual({ revealed: 1, ready: 1 })
  })

  it('удалённое событие не видно ни участнику, ни организатору', async () => {
    const t = createTest()
    const { token, eventId, invite } = await seedEvent(t, { people: 1 })
    await t.run(ctx => ctx.db.patch(eventId as never, { unavailable: true }))
    expect(await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })).toBeNull()
    expect(await t.query(api.events.getByInvite, { invite, now: Date.now() })).toEqual({ kind: 'unavailable', reason: 'deleted' })
    const events = await t.query(api.admin.listEvents, { token })
    expect(events).toHaveLength(0)
  })
})

describe('этапы события', () => {
  it('создание: валидация полей', async () => {
    const t = createTest()
    const token = await adminToken(t)
    const now = Date.now()
    const bad = await t.mutation(api.admin.createEvent, {
      token,
      fields: { name: '', rules: 'Правила', budget: 2000, deadline: now + 86_400_000, exchange: now + 2 * 86_400_000, capacity: 10 },
    })
    expect(bad.ok).toBe(false)
    const pastDeadline = await t.mutation(api.admin.createEvent, {
      token,
      fields: { name: 'Обмен', rules: 'Правила', budget: 2000, deadline: now - 1000, exchange: now + 2 * 86_400_000, capacity: 10 },
    })
    expect(pastDeadline.ok).toBe(false)
    const badBudget = await t.mutation(api.admin.createEvent, {
      token,
      fields: { name: 'Обмен', rules: 'Правила', budget: 0, deadline: now + 86_400_000, exchange: now + 2 * 86_400_000, capacity: 10 },
    })
    expect(badBudget.ok).toBe(false)
    const good = await t.mutation(api.admin.createEvent, {
      token,
      fields: { name: 'Обмен', rules: 'Правила', budget: 2000, deadline: now + 86_400_000, exchange: now + 2 * 86_400_000, capacity: 10 },
    })
    expect(good.ok).toBe(true)
  })

  it('закрытие и открытие регистрации', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t)
    expect(await t.mutation(api.admin.closeRegistration, { token, eventId })).toEqual({ ok: true })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.status).toBe('LOCKED')
    expect(await t.mutation(api.admin.reopenRegistration, { token, eventId })).toEqual({ ok: true })
    const reopened = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(reopened?.status).toBe('REGISTRATION')
  })

  it('жеребьёвка: меньше двух участников невозможна', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 1 })
    const result = await t.mutation(api.admin.draw, { token, eventId })
    expect(result).toEqual({ ok: false, error: 'too-few' })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.drawError).toBe('too-few')
    expect(event?.status).toBe('LOCKED')
  })

  it('жеребьёвка неизменна: повторный запуск не пересчитывает пары', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 4 })
    await t.mutation(api.admin.draw, { token, eventId })
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    const second = await t.mutation(api.admin.draw, { token, eventId })
    expect(second).toEqual({ ok: true, already: true })
    const after = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(after?.pairs).toEqual(detail?.pairs)
  })

  it('завершение возможно только после жеребьёвки', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 2 })
    expect(await t.mutation(api.admin.complete, { token, eventId })).toEqual({ ok: false })
    await t.mutation(api.admin.draw, { token, eventId })
    expect(await t.mutation(api.admin.complete, { token, eventId })).toEqual({ ok: true })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.status).toBe('COMPLETED')
    expect(event?.completedAt).toBeTypeOf('number')
  })

  it('удаление участника: до жеребьёвки можно, после — нет', async () => {
    const t = createTest()
    const { token, eventId, keys } = await seedEvent(t, { people: 3 })
    const people = await peopleOf(t, eventId)
    const removed = await t.mutation(api.admin.removeParticipant, { token, eventId, participantId: people[0]._id })
    expect(removed).toEqual({ ok: true })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.peopleCount).toBe(2)
    expect(keys).toHaveLength(3)

    await t.mutation(api.admin.draw, { token, eventId })
    const peopleAfter = await peopleOf(t, eventId)
    const blocked = await t.mutation(api.admin.removeParticipant, { token, eventId, participantId: peopleAfter[0]._id })
    expect(blocked).toEqual({ ok: false, reason: 'locked' })
  })
})

describe('исключения (чёрные списки)', () => {
  it('валидация: себе, чужому, дублю', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 3 })
    const foreign = await seedEvent(t, { people: 1 })
    const people = await peopleOf(t, eventId)
    const [a, b] = people
    const foreignPerson = (await peopleOf(t, foreign.eventId))[0]
    expect(await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: a._id })).toEqual({ ok: false, reason: 'invalid' })
    expect(await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: foreignPerson._id })).toEqual({ ok: false, reason: 'invalid' })
    expect(await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: b._id })).toEqual({ ok: true })
    expect(await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: b._id })).toEqual({ ok: false, reason: 'duplicate' })
  })

  it('жеребьёвка соблюдает исключения', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 5 })
    const people = await peopleOf(t, eventId)
    const [a, b] = people
    await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: b._id })
    for (let attempt = 0; attempt < 10; attempt++) {
      await t.mutation(api.admin.devResetDraw, { token, eventId })
      const reset = await t.mutation(api.admin.draw, { token, eventId })
      expect(reset.ok).toBe(true)
      const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
      const pair = detail?.pairs.find(item => item.giverId === a._id)
      expect(pair?.receiverId).not.toBe(b._id)
    }
  })

  it('разрешимость: заблокированные исключения дают ошибку, снятие — помогает', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 4 })
    const people = await peopleOf(t, eventId)
    const [a, b, c, d] = people
    await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: b._id })
    await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: c._id })
    await t.mutation(api.admin.addExclusion, { token, eventId, fromId: a._id, toId: d._id })
    const blocked = await t.mutation(api.admin.draw, { token, eventId })
    expect(blocked).toEqual({ ok: false, error: 'unsolvable' })
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(detail?.drawError).toBe('unsolvable')

    for (const exclusion of detail?.exclusions ?? []) {
      await t.mutation(api.admin.removeExclusion, { token, eventId, exclusionId: exclusion.id })
    }
    expect(await t.mutation(api.admin.draw, { token, eventId })).toEqual({ ok: true, already: false })
  })

  it('исключения нельзя менять после жеребьёвки', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 3 })
    await t.mutation(api.admin.draw, { token, eventId })
    const people = await peopleOf(t, eventId)
    const result = await t.mutation(api.admin.addExclusion, { token, eventId, fromId: people[0]._id, toId: people[1]._id })
    expect(result).toEqual({ ok: false, reason: 'locked' })
  })
})

describe('dev-симуляция полного продакшн-процесса', () => {
  it('devCloseNow: счётчик «заканчивается» — регистрация закрывается и жеребьёвка идёт сразу', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 4 })
    const result = await t.mutation(api.admin.devCloseNow, { token, eventId })
    expect(result).toEqual({ ok: true, drawn: true })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.status).toBe('DRAWN')
    expect(event?.deadline).toBeLessThan(Date.now())
    const detail = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(detail?.pairs).toHaveLength(4)
  })

  it('devCloseNow с малым числом участников сообщает ошибку жеребьёвки', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 1 })
    const result = await t.mutation(api.admin.devCloseNow, { token, eventId })
    expect(result).toEqual({ ok: true, drawn: false, error: 'too-few' })
  })

  it('devCloseNow после жеребьёвки недоступен', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 2 })
    await t.mutation(api.admin.draw, { token, eventId })
    expect(await t.mutation(api.admin.devCloseNow, { token, eventId })).toEqual({ ok: false, reason: 'locked' })
  })

  it('devAddTestPeople добавляет гостей во время регистрации', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t)
    const result = await t.mutation(api.admin.devAddTestPeople, { token, eventId, count: 3 })
    expect(result).toEqual({ ok: true, count: 3 })
    const event = await t.run(ctx => ctx.db.get('events', eventId as never))
    expect(event?.peopleCount).toBe(3)
    expect(await t.mutation(api.admin.devAddTestPeople, { token, eventId, count: 3 })).toEqual({ ok: true, count: 3 })

    await t.mutation(api.admin.devCloseNow, { token, eventId })
    expect(await t.mutation(api.admin.devAddTestPeople, { token, eventId, count: 1 })).toEqual({ ok: false, reason: 'locked' })
  })

  it('devAddTestPeople уважает лимит мест', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { capacity: 3 })
    expect(await t.mutation(api.admin.devAddTestPeople, { token, eventId, count: 5 })).toEqual({ ok: false, reason: 'full' })
    expect(await t.mutation(api.admin.devAddTestPeople, { token, eventId, count: 3 })).toEqual({ ok: true, count: 3 })
  })

  it('devResetDraw: полный перезапуск распределения после выхода участника', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 4 })
    await t.mutation(api.admin.draw, { token, eventId })
    const before = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })

    expect(await t.mutation(api.admin.devResetDraw, { token, eventId })).toEqual({ ok: true })
    const reset = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(reset?.event.status).toBe('LOCKED')
    expect(reset?.pairs).toHaveLength(0)

    expect(await t.mutation(api.admin.draw, { token, eventId })).toEqual({ ok: true, already: false })
    const after = await t.query(api.admin.eventDetail, { token, eventId, now: Date.now() })
    expect(after?.pairs).toHaveLength(4)
    expect(before?.pairs).toHaveLength(4)
  })

  it('devResetDraw только для уже проведённой жеребьёвки', async () => {
    const t = createTest()
    const { token, eventId } = await seedEvent(t, { people: 2 })
    expect(await t.mutation(api.admin.devResetDraw, { token, eventId })).toEqual({ ok: false, reason: 'locked' })
  })
})
