import { describe, expect, it } from 'vitest'
import {
  BOX_INTERVALS,
  getBoxCounts,
  getNextBox,
  getNextDueAt,
  getNextDueDate,
  isBoxNumber,
  isDue,
  sortByDueDate,
} from '../../src/lib/leitner'
import type { Flashcard } from '../../src/types'

function makeCard(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'card-1',
    deckId: 'deck-1',
    kind: 'basic',
    question: 'Question',
    answer: 'Answer',
    box: 1,
    dueAt: 1_000,
    createdAt: 1,
    updatedAt: 1,
    lastReviewedAt: null,
    reviewCount: 0,
    correctCount: 0,
    ...overrides,
  }
}

describe('Leitner box rules', () => {
  it('accepts only integer box numbers from 1 to 5', () => {
    expect([1, 2, 3, 4, 5].every(isBoxNumber)).toBe(true)
    expect([0, 6, 1.5, Number.NaN].some(isBoxNumber)).toBe(false)
  })

  it('moves correct answers forward and keeps box five at box five', () => {
    expect([1, 2, 3, 4, 5].map((box) => getNextBox(box as 1 | 2 | 3 | 4 | 5, true)))
      .toEqual([2, 3, 4, 5, 5])
  })

  it('moves every incorrect answer back to box one', () => {
    expect([1, 2, 3, 4, 5].map((box) => getNextBox(box as 1 | 2 | 3 | 4 | 5, false)))
      .toEqual([1, 1, 1, 1, 1])
  })

  it('uses the specified intervals for all five boxes', () => {
    expect(BOX_INTERVALS).toEqual({ 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 })
  })

  it('calculates due dates in days and minutes', () => {
    const now = 1_000_000
    expect(getNextDueAt(3, now, 'days')).toBe(now + 4 * 24 * 60 * 60 * 1000)
    expect(getNextDueAt(4, now, 'minutes')).toBe(now + 8 * 60 * 1000)
  })

  it('treats a card as due at or before the current timestamp', () => {
    expect(isDue(makeCard({ dueAt: 99 }), 100)).toBe(true)
    expect(isDue(makeCard({ dueAt: 100 }), 100)).toBe(true)
    expect(isDue(makeCard({ dueAt: 101 }), 100)).toBe(false)
  })

  it('sorts cards by due date and uses creation time as a tie breaker', () => {
    const cards = [
      makeCard({ id: 'late', dueAt: 300, createdAt: 1 }),
      makeCard({ id: 'newer', dueAt: 100, createdAt: 20 }),
      makeCard({ id: 'older', dueAt: 100, createdAt: 10 }),
    ]
    expect(sortByDueDate(cards).map((card) => card.id)).toEqual(['older', 'newer', 'late'])
    expect(cards[0]?.id).toBe('late') // Sorting must not mutate the original array.
  })

  it('counts cards in each box, including empty boxes', () => {
    const counts = getBoxCounts([
      makeCard({ id: 'a', box: 1 }),
      makeCard({ id: 'b', box: 1 }),
      makeCard({ id: 'c', box: 4 }),
    ])
    expect(counts).toEqual({ 1: 2, 2: 0, 3: 0, 4: 1, 5: 0 })
  })

  it('returns the nearest future review date or null', () => {
    const cards = [makeCard({ dueAt: 10 }), makeCard({ dueAt: 50 }), makeCard({ dueAt: 30 })]
    expect(getNextDueDate(cards, 20)).toBe(30)
    expect(getNextDueDate(cards, 50)).toBeNull()
  })
})
