import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export const wishValidator = v.object({
  id: v.string(),
  name: v.string(),
  description: v.string(),
  url: v.string(),
  image: v.string(),
})

export const eventFieldsValidator = v.object({
  name: v.string(),
  rules: v.string(),
  budget: v.number(),
  deadline: v.number(),
  exchange: v.number(),
  capacity: v.number(),
})

export default defineSchema({
  events: defineTable({
    invite: v.string(),
    name: v.string(),
    rules: v.string(),
    budget: v.number(),
    deadline: v.number(),
    exchange: v.number(),
    capacity: v.number(),
    peopleCount: v.number(),
    status: v.union(
      v.literal('REGISTRATION'),
      v.literal('LOCKED'),
      v.literal('DRAWN'),
      v.literal('COMPLETED'),
    ),
    completedAt: v.optional(v.number()),
    unavailable: v.optional(v.boolean()),
    drawError: v.optional(v.string()),
  })
    .index('by_invite', ['invite'])
    .index('by_status', ['status']),

  participants: defineTable({
    eventId: v.id('events'),
    name: v.string(),
    wishes: v.array(wishValidator),
    status: v.union(
      v.literal('JOINED'),
      v.literal('RECIPIENT_REVEALED'),
      v.literal('GIFT_READY'),
    ),
    key: v.string(),
    expires: v.number(),
    expired: v.optional(v.boolean()),
    joinRequestId: v.optional(v.string()),
    notifications: v.boolean(),
  })
    .index('by_event', ['eventId'])
    .index('by_key', ['key'])
    .index('by_join_request', ['joinRequestId'])
    .index('by_expires', ['expires'])
    .index('by_expired_and_expires', ['expired', 'expires']),

  // Жеребьёвка хранится один раз и не пересчитывается:
  // ровно одна пара на дарителя (индекс by_event_and_giver).
  pairs: defineTable({
    eventId: v.id('events'),
    giverId: v.id('participants'),
    receiverId: v.id('participants'),
  })
    .index('by_event', ['eventId'])
    .index('by_event_and_giver', ['eventId', 'giverId']),

  // Направленные исключения: fromId не может дарить toId.
  exclusions: defineTable({
    eventId: v.id('events'),
    fromId: v.id('participants'),
    toId: v.id('participants'),
  })
    .index('by_event', ['eventId'])
    .index('by_event_from_to', ['eventId', 'fromId', 'toId']),

  adminTokens: defineTable({
    token: v.string(),
    expiresAt: v.number(),
    generation: v.optional(v.number()),
    passwordDigest: v.optional(v.string()),
  }).index('by_token', ['token']).index('by_expiry', ['expiresAt']),

  adminAuthState: defineTable({
    key: v.string(),
    generation: v.number(),
    passwordDigest: v.optional(v.string()),
  }).index('by_key', ['key']),

  adminLoginLimits: defineTable({
    key: v.string(),
    failures: v.number(),
    windowStartedAt: v.number(),
    blockedUntil: v.number(),
  }).index('by_key', ['key']),

  expiryMigrations: defineTable({
    key: v.string(),
    cursor: v.union(v.string(), v.null()),
    complete: v.boolean(),
  }).index('by_key', ['key']),
})
