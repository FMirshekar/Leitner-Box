import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createInitialData,
  exportAppData,
  loadAppData,
  parseImportData,
  saveAppData,
  validateAppData,
} from '../../src/lib/storage'
import type { AppData } from '../../src/types'

class MemoryStorage {
  private readonly values = new Map<string, string>()
  getItem(key: string): string | null { return this.values.get(key) ?? null }
  setItem(key: string, value: string): void { this.values.set(key, String(value)) }
  removeItem(key: string): void { this.values.delete(key) }
  clear(): void { this.values.clear() }
}

let memoryStorage: MemoryStorage

beforeEach(() => {
  memoryStorage = new MemoryStorage()
  vi.stubGlobal('localStorage', memoryStorage)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Local storage and JSON backup', () => {
  it('creates valid initial sample data', () => {
    const data = createInitialData()
    expect(validateAppData(data)).toBe(true)
    expect(data.decks.length).toBeGreaterThan(0)
    expect(data.cards.every((card) => card.box === 1 && card.lastReviewedAt === null)).toBe(true)
  })

  it('saves and loads application data', () => {
    const data = createInitialData()
    saveAppData(data)
    expect(loadAppData()).toEqual(data)
  })

  it('returns sample data when storage is empty', () => {
    expect(validateAppData(loadAppData())).toBe(true)
  })

  it('recovers safely from malformed JSON in local storage', () => {
    memoryStorage.setItem('leitner-box-data-v1', '{broken json')
    expect(validateAppData(loadAppData())).toBe(true)
  })

  it('recovers safely from structurally invalid stored data', () => {
    memoryStorage.setItem('leitner-box-data-v1', JSON.stringify({ version: 99, decks: [], cards: [] }))
    expect(validateAppData(loadAppData())).toBe(true)
  })

  it('exports a backup that can be imported again', () => {
    const original = createInitialData()
    const exported = exportAppData(original)
    const imported = parseImportData(exported)
    expect(imported.decks).toEqual(original.decks)
    expect(imported.cards).toEqual(original.cards)
    expect(imported.settings).toEqual(original.settings)
  })

  it('rejects malformed JSON on import', () => {
    expect(() => parseImportData('{not json')).toThrow()
  })

  it('rejects unsupported versions and broken card-to-deck references', () => {
    const unsupported = { ...createInitialData(), version: 999 }
    expect(validateAppData(unsupported)).toBe(false)

    const brokenRelation: AppData = {
      ...createInitialData(),
      cards: createInitialData().cards.map((card) => ({ ...card, deckId: 'missing-deck' })),
    }
    expect(validateAppData(brokenRelation)).toBe(false)
  })

  it('rejects invalid timer settings', () => {
    const data = createInitialData()
    data.settings.cardTimeLimitSeconds = 4
    expect(validateAppData(data)).toBe(false)
  })

  it('remains usable if the browser storage throws while saving', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('storage unavailable') } })
    expect(() => saveAppData(createInitialData())).not.toThrow()
  })

  it('rejects a cloze card that has no valid hidden answer', () => {
    const data = createInitialData()
    data.cards.push({
      id: 'bad-cloze', deckId: data.decks[0]!.id, kind: 'cloze', question: 'No blank', answer: '',
      box: 1, dueAt: Date.now(), createdAt: Date.now(), updatedAt: Date.now(),
      lastReviewedAt: null, reviewCount: 0, correctCount: 0,
    })
    expect(validateAppData(data)).toBe(false)
  })
})
