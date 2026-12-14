/**
 * Тайный Санта — чистый движок правил жеребьёвки.
 *
 * Модуль не зависит ни от Convex, ни от браузера: его используют бэкенд
 * (`events.ts`, `admin.ts`), фронтенд (типы и хелперы) и тесты.
 *
 * Математическая основа — беспорядок (derangement): перестановка без
 * неподвижных точек, построенная как единый замкнутый цикл
 * A → B → C → D → A при N ≥ 2.
 */

export type EventStatus = 'REGISTRATION' | 'LOCKED' | 'DRAWN' | 'COMPLETED'
export type ParticipantStatus = 'JOINED' | 'RECIPIENT_REVEALED' | 'GIFT_READY'
export type Unavailable = 'invalid' | 'closed' | 'deleted' | 'full'

export type Wish = { id: string; name: string; description: string; url: string; image: string }

export type EventFields = {
  name: string; rules: string; budget: number; deadline: number; exchange: number; capacity: number
}

/** Публичная часть события — без имён участников и без пары «даритель → получатель». */
export type PublicEventInfo = {
  id: string; invite: string; name: string; rules: string; budget: number
  deadline: number; exchange: number; capacity: number; peopleCount: number
  status: EventStatus; completedAt?: number
}

export type ParticipantSummary = {
  id: string; name: string; status: ParticipantStatus; wishes: Wish[]; notifications: boolean
}

export type PairInfo = { giverId: string; giverName: string; receiverId: string; receiverName: string }
export type ExclusionInfo = { id: string; fromId: string; fromName: string; toId: string; toName: string }

export type AdminEventDetail = {
  event: PublicEventInfo
  people: ParticipantSummary[]
  pairs: PairInfo[]
  exclusions: ExclusionInfo[]
  progress: { revealed: number; ready: number }
  drawError: string | null
}

// ---------------------------------------------------------------------------
// Жеребьёвка
// ---------------------------------------------------------------------------

export type DrawPerson = { id: string }

/** Направленное исключение: `from` не может дарить `to`. */
export type Exclusion = { from: string; to: string }

export type DrawError = 'too-few' | 'unsolvable' | 'no-cycle'

export type DrawResult =
  | { ok: true; assignments: Record<string, string> }
  | { ok: false; error: DrawError }

const PAIR_SEPARATOR = '\u0000'

function pairKey(from: string, to: string) {
  return from + PAIR_SEPARATOR + to
}

/** Перестановка Фишера — Йетса. `rng` внедряется для детерминированных тестов. */
export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const result = items.slice()
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/** Ребро допустимо, если это не петля (сам себе) и не запрещено исключением. */
function edgeAllowed(from: string, to: string, banned: Set<string>): boolean {
  return from !== to && !banned.has(pairKey(from, to))
}

/**
 * Проверка назначения по всем правилам:
 * - каждый даритель ровно один раз, каждый получатель ровно один раз (биекция);
 * - никто не дарит сам себе (N ≥ 2);
 * - запрещённые пары исключены;
 * - при N ≥ 3 нет взаимного обмена A ↔ B;
 * - при N ≥ 3 все участники образуют единый замкнутый цикл.
 *
 * Возвращает список нарушений (пустой — всё честно).
 */
export function validateAssignment(
  people: readonly DrawPerson[],
  assignments: Record<string, string>,
  exclusions: readonly Exclusion[] = [],
  options: { noMutual?: boolean } = {},
): string[] {
  const noMutual = options.noMutual ?? true
  const ids = people.map(person => person.id)
  const idSet = new Set(ids)
  const banned = new Set(exclusions.map(exclusion => pairKey(exclusion.from, exclusion.to)))
  const problems: string[] = []

  if (idSet.size !== ids.length) problems.push('duplicate participants')

  const received = new Map<string, number>()
  for (const giver of ids) {
    const receiver = assignments[giver]
    if (receiver === undefined) {
      problems.push(`${giver}: нет получателя`)
      continue
    }
    if (!idSet.has(receiver)) {
      problems.push(`${giver}: неизвестный получатель ${receiver}`)
      continue
    }
    if (giver === receiver) problems.push(`${giver}: дарит сам себе`)
    received.set(receiver, (received.get(receiver) ?? 0) + 1)
  }
  for (const [receiver, count] of received) {
    if (count > 1) problems.push(`${receiver}: получает ${count} подарков`)
  }
  const extraGivers = Object.keys(assignments).filter(id => !idSet.has(id))
  if (extraGivers.length) problems.push(`неизвестные дарители: ${extraGivers.join(', ')}`)
  if (problems.length) return problems

  for (const giver of ids) {
    if (banned.has(pairKey(giver, assignments[giver]))) {
      problems.push(`${giver} → ${assignments[giver]}: запрещённая пара`)
    }
  }

  // Взаимный обмен допустим только при N = 2: это единственная перестановка.
  if (noMutual && ids.length >= 3) {
    for (const giver of ids) {
      if (assignments[assignments[giver]] === giver) {
        problems.push(`взаимный обмен ${giver} ↔ ${assignments[giver]}`)
      }
    }
  }

  // Единый замкнутый цикл: обход из первого участника должен накрыть всех
  // и вернуться в начало.
  if (ids.length >= 3) {
    const seen = new Set<string>()
    let current: string | undefined = ids[0]
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      current = assignments[current]
    }
    if (seen.size !== ids.length || current !== ids[0]) {
      problems.push('это не единый замкнутый цикл')
    }
  }

  return problems
}

/**
 * Теорема Холла: существует ли вообще беспорядок (совершенное паросочетание
 * в двудольном графе «даритель → допустимый получатель»). Проверка разрешимости
 * до жеребьёвки: если исключения заблокировали распределение, жеребьёвку
 * запускать нельзя.
 */
export function isSolvable(people: readonly DrawPerson[], exclusions: readonly Exclusion[] = []): boolean {
  const ids = people.map(person => person.id)
  const banned = new Set(exclusions.map(exclusion => pairKey(exclusion.from, exclusion.to)))
  const matched = new Map<string, string>() // получатель → даритель

  const augment = (giver: string, seen: Set<string>): boolean => {
    for (const receiver of ids) {
      if (seen.has(receiver) || !edgeAllowed(giver, receiver, banned)) continue
      seen.add(receiver)
      const holder = matched.get(receiver)
      if (!holder || augment(holder, seen)) {
        matched.set(receiver, giver)
        return true
      }
    }
    return false
  }

  return ids.every(giver => augment(giver, new Set()))
}

/**
 * Поиск гамильтонова цикла с возвратом (backtracking) — запасной путь,
 * когда случайные перестановки раз за разом не проходят проверку исключений.
 */
function findCycle(
  people: readonly DrawPerson[],
  exclusions: readonly Exclusion[],
  limit: number,
): Record<string, string> | null {
  const ids = people.map(person => person.id)
  if (ids.length < 2) return null
  const banned = new Set(exclusions.map(exclusion => pairKey(exclusion.from, exclusion.to)))
  const path = [ids[0]]
  const inPath = new Set(path)
  let steps = 0

  const visit = (current: string): boolean => {
    if (++steps > limit) return false
    if (path.length === ids.length) return edgeAllowed(current, ids[0], banned)
    for (const next of ids) {
      if (inPath.has(next) || !edgeAllowed(current, next, banned)) continue
      path.push(next)
      inPath.add(next)
      if (visit(next)) return true
      path.pop()
      inPath.delete(next)
    }
    return false
  }

  if (!visit(ids[0])) return null
  return Object.fromEntries(path.map((id, index) => [id, path[(index + 1) % path.length]]))
}

/**
 * Идеальный алгоритм жеребьёвки (пошагово):
 * 1. N < 2 → «too-few» (при N = 2 участники дарят друг другу).
 * 2. Теорема Холла → «unsolvable», если исключения заблокировали распределение.
 * 3. Список перемешивается (Фишер — Йетс), i-й дарит (i+1)-му, последний — первому.
 * 4. Если пара нарушает исключения (или правило взаимного обмена) — перемешивание
 *    повторяется до maxAttempts попыток.
 * 5. Если и это не помогло — поиск цикла с возвратом; иначе «no-cycle».
 */
export function planDraw(
  people: readonly DrawPerson[],
  exclusions: readonly Exclusion[] = [],
  options: { rng?: () => number; maxAttempts?: number; noMutual?: boolean } = {},
): DrawResult {
  if (people.length < 2) return { ok: false, error: 'too-few' }
  if (new Set(people.map(person => person.id)).size !== people.length) {
    return { ok: false, error: 'too-few' }
  }
  if (!isSolvable(people, exclusions)) return { ok: false, error: 'unsolvable' }

  const rng = options.rng ?? Math.random
  const maxAttempts = options.maxAttempts ?? 300
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const order = shuffle(people, rng)
    const assignments: Record<string, string> = {}
    for (let i = 0; i < order.length; i++) {
      assignments[order[i].id] = order[(i + 1) % order.length].id
    }
    if (validateAssignment(people, assignments, exclusions, options).length === 0) {
      return { ok: true, assignments }
    }
  }

  const cycle = findCycle(people, exclusions, 50_000)
  if (cycle && validateAssignment(people, cycle, exclusions, options).length === 0) {
    return { ok: true, assignments: cycle }
  }
  return { ok: false, error: 'no-cycle' }
}

// ---------------------------------------------------------------------------
// Хелперы (используются фронтом и бэкендом)
// ---------------------------------------------------------------------------

/** Эффективный статус: регистрация закрывается автоматически по дедлайну. */
export function eventStatus(event: { status: EventStatus; deadline: number }, now: number): EventStatus {
  return event.status === 'REGISTRATION' && event.deadline <= now ? 'LOCKED' : event.status
}

export function countdown(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  return [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
}

export const money = (value: number) =>
  new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 }).format(value)

export const dateLabel = (value: number, year = false) =>
  new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).format(value)

export const DAY = 86_400_000
export const KEY_TTL = 180 * DAY

/** Сообщения об ошибках жеребьёвки по коду. */
export const drawErrorMessages: Record<DrawError, string> = {
  'too-few': 'Для жеребьёвки нужны хотя бы два участника.',
  'unsolvable': 'Исключения заблокировали жеребьёвку: снимите пару или добавьте участников.',
  'no-cycle': 'Не удалось построить единый цикл: ослабьте исключения и запустите жеребьёвку заново.',
}

/** Удобочитаемый криптостойкий личный код участника. */
export function newKey(): string {
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  const bytes = crypto.getRandomValues(new Uint8Array(20))
  let buffer = 0
  let bits = 0
  let value = ''
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte
    bits += 8
    while (bits >= 5) {
      bits -= 5
      value += alphabet[(buffer >> bits) & 31]
    }
  }
  return value.match(/.{1,5}/g)!.join('-')
}
