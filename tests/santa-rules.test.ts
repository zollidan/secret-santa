/**
 * Юнит-тесты правил Тайного Санты (пункт 1 спецификации).
 * Проверяют математику жеребьёвки независимо от бэкенда.
 */
import { describe, expect, it } from 'vitest'
import {
  countdown,
  isSolvable,
  planDraw,
  newKey,
  shuffle,
  validateAssignment,
  type DrawPerson,
  type Exclusion,
} from '../convex/santa'

describe('личный код', () => {
  it('uses cryptographic entropy and excludes ambiguous characters', () => {
    const key = newKey()
    expect(key.replaceAll('-', '')).toMatch(/^[2-9A-HJ-NP-Z]{32}$/)
    expect(key.split('-').slice(0, -1).every(part => part.length === 5)).toBe(true)
    expect(key.split('-').at(-1)).toHaveLength(2)
    expect(newKey()).not.toBe(key)
  })
})

function people(count: number): DrawPerson[] {
  return Array.from({ length: count }, (_, i) => ({ id: `P${i + 1}` }))
}

/** Детерминированный ГПСЧ (линейный kongruential), чтобы тесты были воспроизводимы. */
function seeded(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 4294967296
  }
}

/**
 * Независимая проверка всех правил беспорядка: не переиспользует
 * validateAssignment, а проверяет правила напрямую.
 */
function assertDerangement(rules: {
  assignments: Record<string, string>
  participants: string[]
  exclusions?: Exclusion[]
  allowMutual?: boolean
}) {
  const { assignments, participants, exclusions = [], allowMutual = false } = rules

  // Биекция: каждый дарит ровно 1 раз и получает ровно 1 раз.
  const given = Object.keys(assignments)
  const received = Object.values(assignments)
  expect(given.sort()).toEqual([...participants].sort())
  expect(received.sort()).toEqual([...participants].sort())
  expect(new Set(received).size).toBe(participants.length)

  // «Не себе».
  for (const giver of participants) {
    expect(assignments[giver]).not.toBe(giver)
  }

  // Запрещённые пары.
  for (const exclusion of exclusions) {
    expect(assignments[exclusion.from]).not.toBe(exclusion.to)
  }

  if (participants.length >= 3 && !allowMutual) {
    // Запрет взаимного обмена A ↔ B.
    for (const giver of participants) {
      expect(assignments[assignments[giver]]).not.toBe(giver)
    }
    // Единый замкнутый цикл: обход из первого накрывает всех и возвращается в начало.
    const seen = new Set<string>()
    let current: string | undefined = participants[0]
    while (current !== undefined && !seen.has(current)) {
      seen.add(current)
      current = assignments[current]
    }
    expect(seen.size).toBe(participants.length)
    expect(current).toBe(participants[0])
  }
}

describe('базовые математические правила', () => {
  it('N < 2: жеребьёвка невозможна (too-few)', () => {
    expect(planDraw(people(0))).toEqual({ ok: false, error: 'too-few' })
    expect(planDraw(people(1))).toEqual({ ok: false, error: 'too-few' })
  })

  it('N = 2: участники дарят друг другу (взаимный обмен единственен)', () => {
    const result = planDraw(people(2))
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.assignments.P1).toBe('P2')
    expect(result.assignments.P2).toBe('P1')
    expect(validateAssignment(people(2), result.assignments)).toEqual([])
  })

  it('N ≥ 3: беспорядок без самоподарков, с биекцией, единым циклом и без взаимных обменов', () => {
    for (let n = 3; n <= 12; n++) {
      const group = people(n)
      for (let iteration = 0; iteration < 25; iteration++) {
        const result = planDraw(group, [], { rng: seeded(n * 1000 + iteration) })
        expect(result.ok).toBe(true)
        if (!result.ok) continue
        assertDerangement({ assignments: result.assignments, participants: group.map(person => person.id) })
        expect(validateAssignment(group, result.assignments)).toEqual([])
      }
    }
  })

  it('статистика: 500 жеребёвок на 8 участников — всегда валины, результат не детерминирован', () => {
    const group = people(8)
    const seen = new Set<string>()
    for (let i = 0; i < 500; i++) {
      const result = planDraw(group)
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      assertDerangement({ assignments: result.assignments, participants: group.map(person => person.id) })
      seen.add(JSON.stringify(result.assignments))
    }
    expect(seen.size).toBeGreaterThan(10)
  })

  it('перестановка Фишера — Йетса: сохраняет состав и детерминирована при фиксированном rng', () => {
    const items = [1, 2, 3, 4, 5, 6, 7]
    const shuffled = shuffle(items, seeded(7))
    expect([...shuffled].sort()).toEqual(items)
    // rng, всегда возвращающий 0, детерминированно меняет порядок
    const alwaysLow = shuffle(items, () => 0)
    expect(alwaysLow).not.toEqual(items)
  })

  it('детерминизм: один seed → один результат', () => {
    const group = people(6)
    const first = planDraw(group, [], { rng: seeded(42) })
    const second = planDraw(group, [], { rng: seeded(42) })
    expect(first).toEqual(second)
  })
})

describe('правила исключений (чёрные списки)', () => {
  it('исключения соблюдаются во многих случайных комбинациях', () => {
    const group = people(6)
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seeded(seed)
      const exclusions: Exclusion[] = group.map(person => ({
        from: person.id,
        to: group[Math.floor(rng() * group.length)].id,
      }))
      const result = planDraw(group, exclusions, { rng: seeded(seed * 7 + 1) })
      expect(result.ok).toBe(true)
      if (!result.ok) continue
      assertDerangement({
        assignments: result.assignments,
        participants: group.map(person => person.id),
        exclusions,
      })
    }
  })

  it('validateAssignment ловит запрещённую пару', () => {
    const group = people(3)
    const assignments = { P1: 'P2', P2: 'P3', P3: 'P1' }
    const violations = validateAssignment(group, assignments, [{ from: 'P1', to: 'P2' }])
    expect(violations.length).toBe(1)
    expect(violations[0]).toContain('запрещённая пара')
  })

  it('backtracking находит цикл, когда случайные перемешивания исчерпаны (maxAttempts = 1)', () => {
    // P1 может дарить только P5 — случайный цикл почти всегда ломается,
    // но гамильтонов цикл существует: P1 → P5 → P2 → P3 → P4 → P1.
    const exclusions: Exclusion[] = [
      { from: 'P1', to: 'P2' },
      { from: 'P1', to: 'P3' },
      { from: 'P1', to: 'P4' },
    ]
    const result = planDraw(people(5), exclusions, { maxAttempts: 1 })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.assignments.P1).toBe('P5')
    assertDerangement({ assignments: result.assignments, participants: ['P1', 'P2', 'P3', 'P4', 'P5'], exclusions })
  })

  it('исключения могут сделать цикл невозможным, даже когда беспорядок существует → no-cycle', () => {
    // P1 может дарить только P4, P4 может дарить только P1 → они образуют запертую двойку;
    // P2/P3 тоже запираются друг в друга. Единый цикл на всех невозможен,
    // хотя паросочетание (беспорядок) существует.
    const exclusions: Exclusion[] = [
      { from: 'P1', to: 'P2' }, { from: 'P1', to: 'P3' },
      { from: 'P4', to: 'P2' }, { from: 'P4', to: 'P3' },
    ]
    expect(isSolvable(people(4), exclusions)).toBe(true)
    expect(planDraw(people(4), exclusions, { maxAttempts: 0 })).toEqual({ ok: false, error: 'no-cycle' })
  })
})

describe('проверка разрешимости (теорема Холла)', () => {
  it('один участник заблокировал всех остальных → решение невозможно', () => {
    const exclusions: Exclusion[] = [
      { from: 'P1', to: 'P2' }, { from: 'P1', to: 'P3' }, { from: 'P1', to: 'P4' },
    ]
    expect(isSolvable(people(4), exclusions)).toBe(false)
    expect(planDraw(people(4), exclusions)).toEqual({ ok: false, error: 'unsolvable' })
  })

  it('все запретили одного участника как получателя → он не может получить подарок', () => {
    const exclusions: Exclusion[] = [
      { from: 'P2', to: 'P1' }, { from: 'P3', to: 'P1' }, { from: 'P4', to: 'P1' },
    ]
    expect(isSolvable(people(4), exclusions)).toBe(false)
  })

  it('N = 2 с взаимным запретом → unsolvable', () => {
    expect(isSolvable(people(2), [{ from: 'P1', to: 'P2' }])).toBe(false)
    expect(planDraw(people(2), [{ from: 'P1', to: 'P2' }])).toEqual({ ok: false, error: 'unsolvable' })
  })

  it('без исключений и с разреженными исключениями решение существует', () => {
    expect(isSolvable(people(10))).toBe(true)
    const sparse: Exclusion[] = people(10).map((person, i) => ({
      from: person.id,
      to: people(10)[(i + 1) % 10].id,
    }))
    expect(isSolvable(people(10), sparse)).toBe(true)
  })
})

describe('validateAssignment: нарушения', () => {
  const group = people(4)

  it('ловит самоподарок', () => {
    const violations = validateAssignment(group, { P1: 'P1', P2: 'P3', P3: 'P4', P4: 'P2' })
    expect(violations.some(violation => violation.includes('дарит сам себе'))).toBe(true)
  })

  it('ловит «никто не получает два» — два получателя', () => {
    const violations = validateAssignment(group, { P1: 'P2', P2: 'P2', P3: 'P3', P4: 'P4' })
    expect(violations.some(violation => violation.includes('получает 2 подарков'))).toBe(true)
  })

  it('ловит отсутствие получателя и лишнего дарителя', () => {
    const violations = validateAssignment(group, { P1: 'P2', P2: 'P3', P3: 'P4', P9: 'P1' })
    expect(violations.some(violation => violation.includes('нет получателя'))).toBe(true)
    expect(violations.some(violation => violation.includes('неизвестные дарители'))).toBe(true)
  })

  it('ловит взаимный обмен при N ≥ 3', () => {
    // Структурно валидный беспорядок из двух двойок: P1 ↔ P2 и P3 ↔ P4.
    const violations = validateAssignment(group, { P1: 'P2', P2: 'P1', P3: 'P4', P4: 'P3' })
    expect(violations.some(violation => violation.includes('взаимный обмен'))).toBe(true)
  })

  it('ловит несколько изолированных циклов вместо единого', () => {
    // Тройка + двойка на 5 участниках: биекция есть, единого цикла нет.
    // Проверим именно цикл, отключив правило взаимного обмена.
    const five = people(5)
    const violations = validateAssignment(
      five,
      { P1: 'P2', P2: 'P3', P3: 'P1', P4: 'P5', P5: 'P4' },
      [],
      { noMutual: false },
    )
    expect(violations.some(violation => violation.includes('единый замкнутый цикл'))).toBe(true)
  })

  it('чистое назначение не даёт нарушений', () => {
    expect(validateAssignment(group, { P1: 'P2', P2: 'P3', P3: 'P4', P4: 'P1' }, [])).toEqual([])
  })

  it('одно исключение не «съедает» другие пары', () => {
    const exclusions: Exclusion[] = [{ from: 'P1', to: 'P2' }]
    const result = planDraw(people(4), exclusions, { rng: seeded(5) })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    // Остальные направления должны быть свободны от ложных срабатываний.
    expect(result.assignments.P1).not.toBe('P2')
    expect(validateAssignment(people(4), result.assignments, exclusions)).toEqual([])
  })
})

describe('хелперы', () => {
  it('countdown разбивает остаток на дни/часы/минуты/секунды', () => {
    const now = 0
    expect(countdown(2 * 86400000 + 3 * 3600000 + 4 * 60000 + 5000, now)).toEqual([2, 3, 4, 5])
    expect(countdown(now - 1000, now)).toEqual([0, 0, 0, 0])
  })
})
