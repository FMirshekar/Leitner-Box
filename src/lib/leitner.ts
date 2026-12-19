import type { BoxNumber, Flashcard, IntervalUnit } from '../types'

export const BOX_INTERVALS: Record<BoxNumber, number> = {
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 16,
}

export function isBoxNumber(value: number): value is BoxNumber {
  return Number.isInteger(value) && value >= 1 && value <= 5
}

export function getNextBox(current: BoxNumber, known: boolean): BoxNumber {
  if (!known) return 1
  return current === 5 ? 5 : (current + 1) as BoxNumber
}

export function getNextDueAt(box: BoxNumber, now: number, unit: IntervalUnit): number {
  const amount = BOX_INTERVALS[box]
  const multiplier = unit === 'days' ? 24 * 60 * 60 * 1000 : 60 * 1000
  return now + amount * multiplier
}

export function isDue(card: Flashcard, now = Date.now()): boolean {
  return card.dueAt <= now
}

export function sortByDueDate(cards: Flashcard[]): Flashcard[] {
  return [...cards].sort((a, b) => a.dueAt - b.dueAt || a.createdAt - b.createdAt)
}

export function getBoxCounts(cards: Flashcard[]): Record<BoxNumber, number> {
  return {
    1: cards.filter((card) => card.box === 1).length,
    2: cards.filter((card) => card.box === 2).length,
    3: cards.filter((card) => card.box === 3).length,
    4: cards.filter((card) => card.box === 4).length,
    5: cards.filter((card) => card.box === 5).length,
  }
}

export function getNextDueDate(cards: Flashcard[], now = Date.now()): number | null {
  const next = cards
    .filter((card) => card.dueAt > now)
    .reduce<number | null>((minimum, card) => minimum === null ? card.dueAt : Math.min(minimum, card.dueAt), null)
  return next
}
