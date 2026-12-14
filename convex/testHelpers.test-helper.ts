/// <reference types="vite/client" />
import { convexTest } from 'convex-test'
import { api } from './_generated/api'
import schema from './schema'

// The extra suffix keeps this Vitest-only module out of Convex's deployment entry points.
const modules = import.meta.glob('./**/*.ts')

export function createTest() {
  return convexTest(schema, modules)
}

export const DAY = 86_400_000
// Test-only fixture: never imported by application code or bundled into dist.
export const TEST_ADMIN_PASSWORD = 'test-fixture-admin-password'

export type TestApp = ReturnType<typeof createTest>

export async function adminToken(t: TestApp): Promise<string> {
  process.env.ADMIN_PASSWORD = TEST_ADMIN_PASSWORD
  const login = await t.mutation(api.admin.login, { code: TEST_ADMIN_PASSWORD })
  if (!login.ok) throw new Error('admin login failed')
  return login.token
}

/** Организатор + событие + участники через публичный API (как в проде). */
export async function seedEvent(
  t: TestApp,
  options: { people?: number; deadlineIn?: number; capacity?: number } = {},
) {
  const now = Date.now()
  const deadline = now + (options.deadlineIn ?? 3 * DAY)
  const token = await adminToken(t)
  const created = await t.mutation(api.admin.createEvent, {
    token,
    fields: {
      name: 'Тестовый обмен',
      rules: 'Подготовь один подарок.',
      budget: 2000,
      // Создание с прошедшим дедлайном отклоняется валидацией — для тестов
      // дедлайн подставляется в базу отдельным шагом.
      deadline: Math.max(deadline, now + 1000),
      exchange: now + 7 * DAY,
      capacity: options.capacity ?? 24,
    },
  })
  if (!created.ok) throw new Error('event create failed')
  const eventId = created.eventId
  const event = await t.run(ctx => ctx.db.get(eventId))
  if (!event) throw new Error('event missing')
  const keys: string[] = []
  for (let i = 0; i < (options.people ?? 0); i++) {
    const joined = await t.mutation(api.events.join, {
      invite: event.invite,
      name: `Участник ${i + 1}`,
      wishes: [],
      now: Date.now(),
      requestId: crypto.randomUUID(),
    })
    if (!joined.ok) throw new Error('join failed')
    keys.push(joined.key)
  }
  // Дедлайн в прошлом подставляется после регистрации: регистрация
  // закрывается только после прихода участников.
  if (deadline <= now) {
    await t.run(ctx => ctx.db.patch(eventId, { deadline }))
  }
  return { token, eventId, invite: event.invite, keys }
}
