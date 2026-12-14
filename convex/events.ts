import { internalMutation, mutation, query } from './_generated/server'
import { v } from 'convex/values'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { wishValidator } from './schema'
import {
  eventStatus,
  KEY_TTL,
  newKey,
  planDraw,
  type DrawError,
  type EventStatus,
  type PublicEventInfo,
  type Wish,
} from './santa'

export function publicEvent(event: Doc<'events'>, status: EventStatus): PublicEventInfo {
  return {
    id: event._id,
    invite: event.invite,
    name: event.name,
    rules: event.rules,
    budget: event.budget,
    deadline: event.deadline,
    exchange: event.exchange,
    capacity: event.capacity,
    peopleCount: event.peopleCount,
    status,
    ...(event.completedAt !== undefined ? { completedAt: event.completedAt } : {}),
  }
}

async function participantByKey(ctx: MutationCtx | QueryCtx, key: string) {
  const person = await ctx.db.query('participants').withIndex('by_key', q => q.eq('key', key)).unique()
  if (person) return person
  const legacy = key.trim().toLowerCase()
  if (legacy.startsWith('santa-')) return ctx.db.query('participants').withIndex('by_key', q => q.eq('key', legacy)).unique()
  const normalized = key.trim().replace(/[\s-]/g, '').toUpperCase()
  return ctx.db.query('participants').withIndex('by_key', q => q.eq('key', normalized.match(/.{1,5}/g)?.join('-') ?? normalized)).unique()
}

// ---------------------------------------------------------------------------
// Публичный API участника
// ---------------------------------------------------------------------------

/** Публичная информация о событии по коду приглашения. Имён участников и пар не содержит. */
export const getByInvite = query({
  args: { invite: v.string(), now: v.number() },
  handler: async (ctx, args) => {
    const event = await ctx.db.query('events').withIndex('by_invite', q => q.eq('invite', args.invite)).unique()
    if (!event) return { kind: 'unavailable' as const, reason: 'invalid' as const }
    if (event.unavailable) return { kind: 'unavailable' as const, reason: 'deleted' as const }
    if (event.status !== 'REGISTRATION' || event.deadline <= args.now) {
      return { kind: 'unavailable' as const, reason: 'closed' as const }
    }
    if (event.peopleCount >= event.capacity) return { kind: 'unavailable' as const, reason: 'full' as const }
    return { kind: 'ok' as const, event: publicEvent(event, 'REGISTRATION') }
  },
})

export const join = mutation({
  args: { invite: v.string(), name: v.string(), wishes: v.array(wishValidator), now: v.number(), requestId: v.string() },
  handler: async (ctx, args) => {
    const now = Date.now()
    const requestId = args.requestId.trim()
    if (requestId.length < 20 || requestId.length > 100) return { ok: false as const, reason: 'invalid' as const }
    const name = args.name.trim()
    if (!name) return { ok: false as const, reason: 'invalid' as const }
    const event = await ctx.db.query('events').withIndex('by_invite', q => q.eq('invite', args.invite)).unique()
    if (!event) return { ok: false as const, reason: 'invalid' as const }
    const prior = await ctx.db.query('participants').withIndex('by_join_request', q => q.eq('joinRequestId', requestId)).unique()
    if (prior) {
      if (prior.eventId !== event._id || prior.expired) return { ok: false as const, reason: 'invalid' as const }
      return { ok: true as const, participantId: prior._id, eventId: event._id, key: prior.key }
    }
    if (event.unavailable) return { ok: false as const, reason: 'deleted' as const }
    if (event.status !== 'REGISTRATION' || event.deadline <= now) {
      return { ok: false as const, reason: 'closed' as const }
    }
    if (event.peopleCount >= event.capacity) return { ok: false as const, reason: 'full' as const }
    const key = newKey()
    const participantId = await ctx.db.insert('participants', {
      eventId: event._id,
      name,
      wishes: args.wishes.slice(0, 50),
      status: 'JOINED',
      key,
      expires: now + KEY_TTL,
      expired: false,
      joinRequestId: requestId,
      notifications: false,
    })
    await ctx.db.patch(event._id, { peopleCount: event.peopleCount + 1 })
    return { ok: true as const, participantId, eventId: event._id, key }
  },
})

/**
 * Состояние «я в игре». Приватность: возвращаются только данные самого
 * участника и его получатель. Кто кому выпал — никогда.
 */
export const myState = query({
  args: { eventId: v.id('events'), key: v.string(), now: v.number() },
  handler: async (ctx, args) => {
    const person = await participantByKey(ctx, args.key)
    if (!person || person.eventId !== args.eventId || person.expired) return { kind: 'invalid' as const }
    const event = await ctx.db.get(args.eventId)
    if (!event) return { kind: 'invalid' as const }
    if (event.unavailable) return { kind: 'unavailable' as const, reason: 'deleted' as const }

    let recipient: { name: string; wishes: Wish[] } | null = null
    if (event.status === 'DRAWN' || event.status === 'COMPLETED') {
      const pair = await ctx.db
        .query('pairs')
        .withIndex('by_event_and_giver', q => q.eq('eventId', args.eventId).eq('giverId', person._id))
        .unique()
      if (pair) {
        const receiver = await ctx.db.get(pair.receiverId)
        if (receiver) recipient = { name: receiver.name, wishes: receiver.wishes }
      }
    }
    return {
      kind: 'ok' as const,
      event: publicEvent(event, eventStatus(event, args.now)),
      person: {
        id: person._id,
        name: person.name,
        status: person.status,
        notifications: person.notifications,
        wishes: person.wishes,
      },
      recipient,
    }
  },
})

/**
 * Раскрытие получателя. Неизменяемость результата: пара уже хранится в базе,
 * повторный вызов возвращает ту же пару и не генерирует новую.
 */
export const reveal = mutation({
  args: { eventId: v.id('events'), key: v.string() },
  handler: async (ctx, args) => {
    const person = await participantByKey(ctx, args.key)
    if (!person || person.eventId !== args.eventId || person.expires <= Date.now()) return { ok: false as const, reason: 'invalid' as const }
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable || (event.status !== 'DRAWN' && event.status !== 'COMPLETED')) {
      return { ok: false as const, reason: 'not-drawn' as const }
    }
    const pair = await ctx.db
      .query('pairs')
      .withIndex('by_event_and_giver', q => q.eq('eventId', event._id).eq('giverId', person._id))
      .unique()
    if (!pair) return { ok: false as const, reason: 'invalid' as const }
    const receiver = await ctx.db.get(pair.receiverId)
    if (!receiver) return { ok: false as const, reason: 'invalid' as const }
    if (person.status === 'JOINED') {
      await ctx.db.patch(person._id, { status: 'RECIPIENT_REVEALED' })
    }
    return { ok: true as const, recipient: { name: receiver.name, wishes: receiver.wishes } }
  },
})

export const setReady = mutation({
  args: { eventId: v.id('events'), key: v.string() },
  handler: async (ctx, args) => {
    const person = await participantByKey(ctx, args.key)
    if (!person || person.eventId !== args.eventId || person.expires <= Date.now()) return { ok: false as const }
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) return { ok: false as const }
    if (person.status === 'GIFT_READY') {
      await ctx.db.patch(person._id, { status: 'RECIPIENT_REVEALED' })
      return { ok: true as const, status: 'RECIPIENT_REVEALED' as const }
    }
    if (person.status === 'RECIPIENT_REVEALED') {
      await ctx.db.patch(person._id, { status: 'GIFT_READY' })
      return { ok: true as const, status: 'GIFT_READY' as const }
    }
    return { ok: false as const }
  },
})

export const setNotifications = mutation({
  args: { eventId: v.id('events'), key: v.string(), enabled: v.boolean() },
  handler: async (ctx, args) => {
    const person = await participantByKey(ctx, args.key)
    if (!person || person.eventId !== args.eventId || person.expires <= Date.now()) return { ok: false as const }
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) return { ok: false as const }
    await ctx.db.patch(person._id, { notifications: args.enabled })
    return { ok: true as const }
  },
})

export const updateWishes = mutation({
  args: { eventId: v.id('events'), key: v.string(), wishes: v.array(wishValidator) },
  handler: async (ctx, args) => {
    const person = await participantByKey(ctx, args.key)
    if (!person || person.eventId !== args.eventId || person.expires <= Date.now()) return { ok: false as const }
    const event = await ctx.db.get(args.eventId)
    if (!event || event.unavailable) return { ok: false as const }
    await ctx.db.patch(person._id, { wishes: args.wishes.slice(0, 50) })
    return { ok: true as const }
  },
})

/** Восстановление доступа по личному ключу. */
export const recover = mutation({
  args: { key: v.string(), now: v.number() },
  handler: async (ctx, args) => {
    const key = args.key.trim()
    if (!key) return { ok: false as const, reason: 'invalid' as const }
    const person = await participantByKey(ctx, key)
    if (!person) return { ok: false as const, reason: 'invalid' as const }
    const event = await ctx.db.get(person.eventId)
    if (!event || event.unavailable || person.expires <= Date.now()) {
      return { ok: false as const, reason: 'expired' as const }
    }
    return { ok: true as const, eventId: person.eventId, key: person.key }
  },
})

// ---------------------------------------------------------------------------
// Жеребьёвка и обработка дедлайнов
// ---------------------------------------------------------------------------

/**
 * Проводит жеребьёвку события. Идемпотентна: если пары уже есть —
 * ничего не пересчитывает (неизменяемость результата).
 */
export async function drawNow(
  ctx: MutationCtx,
  event: Doc<'events'>,
): Promise<{ ok: true } | { ok: false; error: DrawError }> {
  const existing = await ctx.db.query('pairs').withIndex('by_event', q => q.eq('eventId', event._id)).first()
  if (existing) return { ok: true }
  const participants = await ctx.db
    .query('participants')
    .withIndex('by_event', q => q.eq('eventId', event._id))
    .take(event.capacity)
  if (participants.length < 2) return { ok: false, error: 'too-few' }
  const exclusionDocs = await ctx.db
    .query('exclusions')
    .withIndex('by_event', q => q.eq('eventId', event._id))
    .take(10_000)
  const exclusions = exclusionDocs.map(doc => ({ from: doc.fromId, to: doc.toId }))
  const result = planDraw(participants.map(person => ({ id: person._id })), exclusions)
  if (!result.ok) return { ok: false, error: result.error }
  for (const [giverId, receiverId] of Object.entries(result.assignments)) {
    await ctx.db.insert('pairs', {
      eventId: event._id,
      giverId: giverId as Id<'participants'>,
      receiverId: receiverId as Id<'participants'>,
    })
  }
  await ctx.db.patch(event._id, { status: 'DRAWN', drawError: '' })
  return { ok: true }
}

/**
 * Продвигает событие по времени: закрывает регистрацию по дедлайну и,
 * когда счётчик закончился, запускает жеребьёвку.
 */
export async function advanceEvent(
  ctx: MutationCtx,
  event: Doc<'events'>,
  now: number,
): Promise<'drawn' | 'skipped' | { error: DrawError }> {
  if (event.unavailable || event.status === 'DRAWN' || event.status === 'COMPLETED') return 'skipped'
  if (event.status === 'REGISTRATION' && event.deadline <= now) {
    await ctx.db.patch(event._id, { status: 'LOCKED' })
    event = { ...event, status: 'LOCKED' }
  }
  if (event.status !== 'LOCKED' || event.deadline > now) return 'skipped'
  const hasPairs = await ctx.db.query('pairs').withIndex('by_event', q => q.eq('eventId', event._id)).first()
  if (hasPairs) return 'skipped'
  const result = await drawNow(ctx, event)
  if (!result.ok) {
    await ctx.db.patch(event._id, { drawError: result.error })
    return { error: result.error }
  }
  return 'drawn'
}

/**
 * Плановая обработка: регистрация закрывается по дедлайну,
 * и при окончании счётчика начинается жеребьёвка.
 */
export const processDeadlines = internalMutation({
  args: { now: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now()
    const report: { drawn: number; failed: { invite: string; error: DrawError }[] } = { drawn: 0, failed: [] }
    const open = await ctx.db.query('events').withIndex('by_status', q => q.eq('status', 'REGISTRATION')).take(100)
    const closed = await ctx.db.query('events').withIndex('by_status', q => q.eq('status', 'LOCKED')).take(100)
    for (const event of [...open, ...closed]) {
      const outcome = await advanceEvent(ctx, event, now)
      if (outcome === 'drawn') report.drawn++
      else if (typeof outcome === 'object') report.failed.push({ invite: event.invite, error: outcome.error })
    }
    return report
  },
})

/** Материализует истечение ключей/сессий, чтобы реактивные query обновлялись. */
export const processExpirations = internalMutation({
  args: { now: v.optional(v.number()) },
  returns: v.object({ participants: v.number(), adminSessions: v.number() }),
  handler: async (ctx, args) => {
    const now = args.now ?? Date.now()
    const migration = await ctx.db.query('expiryMigrations').withIndex('by_key', q => q.eq('key', 'participants-expiry-v1')).unique()
    const migrationPage = migration?.complete
      ? null
      : await ctx.db.query('participants').order('asc').paginate({ numItems: 100, cursor: migration?.cursor ?? null })
    if (migrationPage) {
      for (const person of migrationPage.page) {
        if (person.expired === undefined) await ctx.db.patch(person._id, { expired: person.expires <= now })
      }
      if (migration) await ctx.db.patch(migration._id, { cursor: migrationPage.continueCursor, complete: migrationPage.isDone })
      else await ctx.db.insert('expiryMigrations', { key: 'participants-expiry-v1', cursor: migrationPage.continueCursor, complete: migrationPage.isDone })
    }
    const people = await ctx.db.query('participants')
      .withIndex('by_expired_and_expires', q => q.eq('expired', false).lte('expires', now))
      .take(100)
    for (const person of people) {
      if (!person.expired) await ctx.db.patch(person._id, { expired: true })
    }
    const sessions = await ctx.db.query('adminTokens').withIndex('by_expiry', q => q.lte('expiresAt', now)).take(100)
    for (const session of sessions) await ctx.db.delete(session._id)
    return { participants: people.length, adminSessions: sessions.length }
  },
})
