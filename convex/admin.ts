import { mutation, query } from './_generated/server'
import { v } from 'convex/values'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { advanceEvent, drawNow, publicEvent } from './events'
import { eventFieldsValidator } from './schema'
import { eventStatus, ADMIN_CODE, KEY_TTL, newKey, type AdminEventDetail, type DrawError } from './santa'

const TOKEN_TTL = 7 * 86_400_000

async function requireAdmin(ctx: MutationCtx | QueryCtx, token: string): Promise<Doc<'adminTokens'>> {
  const session = await ctx.db.query('adminTokens').withIndex('by_token', q => q.eq('token', token)).unique()
  if (!session || session.expiresAt <= Date.now()) throw new Error('unauthorized')
  return session
}

function validateFields(fields: { name: string; rules: string; budget: number; deadline: number; exchange: number; capacity: number }, now: number, peopleCount: number): string {
  const name = fields.name.trim()
  const rules = fields.rules.trim()
  if (!name || !rules) return 'Укажи название и правила обмена.'
  if (!Number.isFinite(fields.deadline) || !Number.isFinite(fields.exchange) || fields.deadline <= now) {
    return 'Выбери будущий срок регистрации и дату обмена.'
  }
  if (fields.exchange <= fields.deadline) return 'Обмен должен пройти после окончания регистрации.'
  if (!Number.isInteger(fields.budget) || fields.budget < 1 || fields.budget > 1_000_000) {
    return 'Укажи бюджет от 1 до 1 000 000 ₽.'
  }
  if (!Number.isInteger(fields.capacity) || fields.capacity < Math.max(2, peopleCount) || fields.capacity > 100) {
    return 'Лимит должен быть от 2 до 100 и не меньше текущего числа участников.'
  }
  return ''
}

// ---------------------------------------------------------------------------
// Сессии организатора
// ---------------------------------------------------------------------------

export const login = mutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    if (args.code.trim() !== ADMIN_CODE) return { ok: false as const }
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`
    await ctx.db.insert('adminTokens', { token, expiresAt: Date.now() + TOKEN_TTL })
    return { ok: true as const, token }
  },
})

export const logout = mutation({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const session = await ctx.db.query('adminTokens').withIndex('by_token', q => q.eq('token', args.token)).unique()
    if (session) await ctx.db.delete(session._id)
    return { ok: true as const }
  },
})

// ---------------------------------------------------------------------------
// Чтение (приватно: только по валидному токену организатора)
// ---------------------------------------------------------------------------

export const listEvents = query({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const events = await ctx.db.query('events').order('desc').take(50)
    return events
      .filter(event => !event.unavailable)
      .map(event => ({
        id: event._id, invite: event.invite, name: event.name,
        status: event.status, peopleCount: event.peopleCount, capacity: event.capacity,
      }))
  },
})

/**
 * Полный пульт организатора: событие, участники, прогресс, запрещённые пары
 * и сама таблица «кто кому» — только здесь, в скрытом админ-маршруте.
 */
export const eventDetail = query({
  args: { token: v.string(), eventId: v.id('events'), now: v.number() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) return null
    const people = await ctx.db
      .query('participants')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(event.capacity)
    const nameOf = new Map(people.map(person => [person._id, person.name]))
    const pairs = await ctx.db
      .query('pairs')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(event.capacity)
    const exclusions = await ctx.db
      .query('exclusions')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(200)
    return {
      event: publicEvent(event, eventStatus(event, args.now)),
      people: people.map(person => ({
        id: person._id, name: person.name, status: person.status,
        wishes: person.wishes, notifications: person.notifications,
      })),
      pairs: pairs.map(pair => ({
        giverId: pair.giverId,
        giverName: nameOf.get(pair.giverId) ?? '—',
        receiverId: pair.receiverId,
        receiverName: nameOf.get(pair.receiverId) ?? '—',
      })),
      exclusions: exclusions.map(exclusion => ({
        id: exclusion._id,
        fromId: exclusion.fromId,
        fromName: nameOf.get(exclusion.fromId) ?? '—',
        toId: exclusion.toId,
        toName: nameOf.get(exclusion.toId) ?? '—',
      })),
      progress: {
        revealed: people.filter(person => person.status !== 'JOINED').length,
        ready: people.filter(person => person.status === 'GIFT_READY').length,
      },
      drawError: event.drawError || null,
    } satisfies AdminEventDetail
  },
})

// ---------------------------------------------------------------------------
// Управление событием
// ---------------------------------------------------------------------------

export const createEvent = mutation({
  args: { token: v.string(), fields: eventFieldsValidator },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const problem = validateFields(args.fields, Date.now(), 0)
    if (problem) return { ok: false as const, problem }
    let invite = ''
    for (let attempt = 0; attempt < 5; attempt++) {
      invite = crypto.randomUUID().slice(0, 13)
      const existing = await ctx.db.query('events').withIndex('by_invite', q => q.eq('invite', invite)).first()
      if (!existing) break
    }
    const eventId = await ctx.db.insert('events', {
      invite,
      name: args.fields.name.trim(),
      rules: args.fields.rules.trim(),
      budget: args.fields.budget,
      deadline: args.fields.deadline,
      exchange: args.fields.exchange,
      capacity: args.fields.capacity,
      peopleCount: 0,
      status: 'REGISTRATION',
      drawError: '',
    })
    return { ok: true as const, eventId }
  },
})

export const updateEvent = mutation({
  args: { token: v.string(), eventId: v.id('events'), fields: eventFieldsValidator },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable || (event.status !== 'REGISTRATION' && event.status !== 'LOCKED')) {
      return { ok: false as const, problem: 'Событие уже нельзя изменять.' }
    }
    const problem = validateFields(args.fields, Date.now(), event.peopleCount)
    if (problem) return { ok: false as const, problem }
    await ctx.db.patch(event._id, {
      name: args.fields.name.trim(),
      rules: args.fields.rules.trim(),
      budget: args.fields.budget,
      deadline: args.fields.deadline,
      exchange: args.fields.exchange,
      capacity: args.fields.capacity,
    })
    return { ok: true as const }
  },
})

export const closeRegistration = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.status !== 'REGISTRATION') return { ok: false as const }
    await ctx.db.patch(event._id, { status: 'LOCKED' })
    return { ok: true as const }
  },
})

export const reopenRegistration = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.status !== 'LOCKED' || event.deadline <= Date.now()) return { ok: false as const }
    await ctx.db.patch(event._id, { status: 'REGISTRATION' })
    return { ok: true as const }
  },
})

/**
 * Ручной запуск жеребьёвки (организатор может сделать это раньше дедлайна).
 * Неизменяемость: повторный вызов не пересчитывает существующие пары.
 */
export const draw = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) return { ok: false as const, error: 'invalid' as const }
    if (event.status === 'DRAWN' || event.status === 'COMPLETED') return { ok: true as const, already: true }
    if (event.status === 'REGISTRATION') await ctx.db.patch(event._id, { status: 'LOCKED' })
    const result = await drawNow(ctx, { ...event, status: 'LOCKED' })
    if (!result.ok) {
      await ctx.db.patch(event._id, { drawError: result.error })
      return { ok: false as const, error: result.error }
    }
    return { ok: true as const, already: false }
  },
})

export const complete = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.status !== 'DRAWN') return { ok: false as const }
    await ctx.db.patch(event._id, { status: 'COMPLETED', completedAt: Date.now() })
    return { ok: true as const }
  },
})

/**
 * Удаление участника. После жеребьёвки блокируется: если кто-то вышел,
 * требуется полный перезапуск распределения (см. devResetDraw).
 */
export const removeParticipant = mutation({
  args: { token: v.string(), eventId: v.id('events'), participantId: v.id('participants') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    const person = await ctx.db.get(args.participantId)
    if (!event || !person || person.eventId !== event._id) return { ok: false as const, reason: 'invalid' as const }
    if (event.status !== 'REGISTRATION' && event.status !== 'LOCKED') {
      return { ok: false as const, reason: 'locked' as const }
    }
    const hasPairs = await ctx.db.query('pairs').withIndex('by_event', q => q.eq('eventId', event._id)).first()
    if (hasPairs) return { ok: false as const, reason: 'locked' as const }
    await ctx.db.delete(person._id)
    await ctx.db.patch(event._id, { peopleCount: Math.max(0, event.peopleCount - 1) })
    return { ok: true as const }
  },
})

// ---------------------------------------------------------------------------
// Исключения (чёрные списки)
// ---------------------------------------------------------------------------

export const addExclusion = mutation({
  args: { token: v.string(), eventId: v.id('events'), fromId: v.id('participants'), toId: v.id('participants') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    if (args.fromId === args.toId) return { ok: false as const, reason: 'invalid' as const }
    const event = await ctx.db.get(args.eventId)
    if (!event || (event.status !== 'REGISTRATION' && event.status !== 'LOCKED')) {
      return { ok: false as const, reason: 'locked' as const }
    }
    const from = await ctx.db.get(args.fromId)
    const to = await ctx.db.get(args.toId)
    if (!from || !to || from.eventId !== event._id || to.eventId !== event._id) {
      return { ok: false as const, reason: 'invalid' as const }
    }
    const existingExclusions = await ctx.db
      .query('exclusions')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(200)
    if (existingExclusions.some(exclusion => exclusion.fromId === args.fromId && exclusion.toId === args.toId)) {
      return { ok: false as const, reason: 'duplicate' as const }
    }
    await ctx.db.insert('exclusions', { eventId: event._id, fromId: args.fromId, toId: args.toId })
    return { ok: true as const }
  },
})

export const removeExclusion = mutation({
  args: { token: v.string(), eventId: v.id('events'), exclusionId: v.id('exclusions') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const exclusion = await ctx.db.get(args.exclusionId)
    if (!exclusion || exclusion.eventId !== args.eventId) return { ok: false as const }
    await ctx.db.delete(args.exclusionId)
    return { ok: true as const }
  },
})

// ---------------------------------------------------------------------------
// Dev-симуляция полного продакшн-процесса (видна только в dev-режиме UI)
// ---------------------------------------------------------------------------

/** Симуляция «счётчик закончился»: дедлайн в прошлое + жеребьёвка сразу. */
export const devCloseNow = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable || (event.status !== 'REGISTRATION' && event.status !== 'LOCKED')) {
      return { ok: false as const, reason: 'locked' as const }
    }
    const now = Date.now()
    await ctx.db.patch(event._id, { deadline: now - 1 })
    const outcome = await advanceEvent(ctx, { ...event, deadline: now - 1 }, now)
    if (outcome === 'drawn') return { ok: true as const, drawn: true }
    if (typeof outcome === 'object') return { ok: true as const, drawn: false, error: outcome.error as DrawError }
    return { ok: true as const, drawn: false }
  },
})

/** Симуляция притока участников: добавить тестовых гостей. */
export const devAddTestPeople = mutation({
  args: { token: v.string(), eventId: v.id('events'), count: v.number() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable || event.status !== 'REGISTRATION') {
      return { ok: false as const, reason: 'locked' as const }
    }
    const count = Math.min(Math.max(1, Math.floor(args.count)), 10)
    if (event.peopleCount + count > event.capacity) return { ok: false as const, reason: 'full' as const }
    for (let i = 0; i < count; i++) {
      await ctx.db.insert('participants', {
        eventId: event._id,
        name: `Гость ${event.peopleCount + i + 1}`,
        wishes: [],
        status: 'JOINED',
        key: newKey(),
        expires: Date.now() + KEY_TTL,
        notifications: false,
      })
    }
    await ctx.db.patch(event._id, { peopleCount: event.peopleCount + count })
    return { ok: true as const, count }
  },
})

/** Симуляция «кто-то вышел»: полный перезапуск распределения. */
export const devResetDraw = mutation({
  args: { token: v.string(), eventId: v.id('events') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable || event.status !== 'DRAWN') {
      return { ok: false as const, reason: 'locked' as const }
    }
    const pairs = await ctx.db
      .query('pairs')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(event.capacity)
    for (const pair of pairs) await ctx.db.delete(pair._id)
    await ctx.db.patch(event._id, { status: 'LOCKED', drawError: '' })
    return { ok: true as const }
  },
})