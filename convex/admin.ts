import { internalMutation, mutation, query, env } from './_generated/server'
import { v } from 'convex/values'
import { paginationOptsValidator, paginationResultValidator } from 'convex/server'
import { internal } from './_generated/api'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'
import { advanceEvent, drawNow, publicEvent } from './events'
import { eventFieldsValidator } from './schema'
import { eventStatus, KEY_TTL, newKey, type AdminEventDetail, type DrawError } from './santa'

const TOKEN_TTL = 7 * 86_400_000

async function passwordDigest(password: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password))
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function requireAdmin(ctx: MutationCtx | QueryCtx, token: string, enforceWallClock = true): Promise<Doc<'adminTokens'>> {
  const session = await ctx.db.query('adminTokens').withIndex('by_token', q => q.eq('token', token)).unique()
  const authState = await ctx.db.query('adminAuthState').withIndex('by_key', q => q.eq('key', 'global')).unique()
  const password = env.ADMIN_PASSWORD
  const digest = password ? await passwordDigest(password) : ''
  if (!session || (enforceWallClock && session.expiresAt <= Date.now()) || !authState || !digest || session.passwordDigest !== digest || authState.passwordDigest !== digest || session.generation !== authState.generation) throw new Error('unauthorized')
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
  returns: v.union(v.object({ ok: v.literal(false) }), v.object({ ok: v.literal(true), token: v.string() })),
  handler: async (ctx, args) => {
    const now = Date.now()
    const password = env.ADMIN_PASSWORD
    if (!password) return { ok: false as const }
    const limit = await ctx.db.query('adminLoginLimits').withIndex('by_key', q => q.eq('key', 'global')).unique()
    if (limit?.blockedUntil && limit.blockedUntil > now) return { ok: false as const }
    if (args.code !== password) {
      if (!limit) await ctx.db.insert('adminLoginLimits', { key: 'global', failures: 1, windowStartedAt: now, blockedUntil: 0 })
      else {
        const failures = now - limit.windowStartedAt > 15 * 60_000 ? 1 : limit.failures + 1
        await ctx.db.patch(limit._id, { failures, windowStartedAt: failures === 1 ? now : limit.windowStartedAt, blockedUntil: failures >= 10 ? now + 15 * 60_000 : 0 })
      }
      return { ok: false as const }
    }
    if (limit) await ctx.db.patch(limit._id, { failures: 0, windowStartedAt: now, blockedUntil: 0 })
    const digest = await passwordDigest(password)
    const authState = await ctx.db.query('adminAuthState').withIndex('by_key', q => q.eq('key', 'global')).unique()
    const generation = authState ? (authState.passwordDigest === digest ? authState.generation : authState.generation + 1) : 1
    if (authState) await ctx.db.patch(authState._id, { generation, passwordDigest: digest })
    else await ctx.db.insert('adminAuthState', { key: 'global', generation, passwordDigest: digest })
    const token = `${crypto.randomUUID()}${crypto.randomUUID()}`
    const expiresAt = now + TOKEN_TTL
    await ctx.db.insert('adminTokens', { token, expiresAt, generation, passwordDigest: digest })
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
  args: { token: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({
    id: v.id('events'),
    invite: v.string(),
    name: v.string(),
    status: v.union(v.literal('REGISTRATION'), v.literal('LOCKED'), v.literal('DRAWN'), v.literal('COMPLETED')),
    exchange: v.number(),
    peopleCount: v.number(),
    capacity: v.number(),
  })),
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token, false)
    const page = await ctx.db.query('events').order('desc').paginate(args.paginationOpts)
    return { ...page, page: page.page.filter(event => !event.unavailable).map(event => ({
        id: event._id, invite: event.invite, name: event.name,
        status: event.status, exchange: event.exchange, peopleCount: event.peopleCount, capacity: event.capacity,
      })) }
  },
})

/**
 * Полный пульт организатора: событие, участники, прогресс, запрещённые пары
 * и сама таблица «кто кому» — только здесь, в скрытом админ-маршруте.
 */
export const eventDetail = query({
  args: { token: v.string(), eventId: v.id('events'), now: v.number() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token, false)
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
      exclusions: [],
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
    const existingExclusion = await ctx.db
      .query('exclusions')
      .withIndex('by_event_from_to', q => q.eq('eventId', event._id).eq('fromId', args.fromId).eq('toId', args.toId))
      .first()
    if (existingExclusion) {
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
      .take(event.capacity * Math.max(0, event.capacity - 1))
    for (const pair of pairs) await ctx.db.delete(pair._id)
    await ctx.db.patch(event._id, { status: 'LOCKED', drawError: '' })
    return { ok: true as const }
  },
})

export const deleteEvent = mutation({
  args: { token: v.string(), eventId: v.id('events'), confirmationName: v.string() },
  returns: v.union(v.object({ ok: v.literal(false) }), v.object({ ok: v.literal(true) })),
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.name !== args.confirmationName) return { ok: false as const }
    await ctx.db.patch(event._id, { unavailable: true })
    await ctx.scheduler.runAfter(0, internal.admin.cleanupDeletedEvent, { eventId: event._id })
    return { ok: true as const }
  },
})

export const listExclusions = query({
  args: { token: v.string(), eventId: v.id('events'), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({
    id: v.id('exclusions'),
    fromId: v.id('participants'),
    fromName: v.string(),
    toId: v.id('participants'),
    toName: v.string(),
  })),
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.token, false)
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) {
      return { page: [], isDone: true, continueCursor: '' }
    }
    const page = await ctx.db.query('exclusions')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .paginate(args.paginationOpts)
    const people = await ctx.db.query('participants')
      .withIndex('by_event', q => q.eq('eventId', event._id))
      .take(event.capacity)
    const nameOf = new Map(people.map(person => [person._id, person.name]))
    return {
      ...page,
      page: page.page.map(exclusion => ({
        id: exclusion._id,
        fromId: exclusion.fromId,
        fromName: nameOf.get(exclusion.fromId) ?? '—',
        toId: exclusion.toId,
        toName: nameOf.get(exclusion.toId) ?? '—',
      })),
    }
  },
})

export const cleanupDeletedEvent = internalMutation({
  args: { eventId: v.id('events') },
  returns: v.null(),
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId)
    if (!event) return null
    const participants = await ctx.db.query('participants').withIndex('by_event', q => q.eq('eventId', eventId)).take(100)
    const pairs = await ctx.db.query('pairs').withIndex('by_event', q => q.eq('eventId', eventId)).take(100)
    const exclusions = await ctx.db.query('exclusions').withIndex('by_event', q => q.eq('eventId', eventId)).take(100)
    for (const row of participants) await ctx.db.delete(row._id)
    for (const row of pairs) await ctx.db.delete(row._id)
    for (const row of exclusions) await ctx.db.delete(row._id)
    if (participants.length || pairs.length || exclusions.length) {
      await ctx.scheduler.runAfter(0, internal.admin.cleanupDeletedEvent, { eventId })
    } else {
      await ctx.db.delete(eventId)
    }
    return null
  },
})
