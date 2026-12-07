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
    notifications: v.boolean(),
  })
    .index('by_event', ['eventId'])
    .index('by_key', ['key']),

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
    .index('by_event', ['eventId']),

  adminTokens: defineTable({
    token: v.string(),
    expiresAt: v.number(),
  }).index('by_token', ['token']),
})