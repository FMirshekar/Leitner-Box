import type { AppData, Deck, Flashcard, ReviewRecord, Settings, StudySession } from '../types'
import { isBoxNumber } from './leitner'
import { extractClozeAnswers } from './cloze'

const STORAGE_KEY = 'leitner-box-data-v1'

const now = Date.now()
const sampleDeckId = 'deck-sample-basics'

export function createInitialData(): AppData {
  const sampleCards: Flashcard[] = [
    makeSampleCard('card-sample-1', sampleDeckId, 'JavaScript چیست؟', 'زبان برنامه‌نویسی سطح بالا برای وب و محیط‌های مختلف.', now),
    makeSampleCard('card-sample-2', sampleDeckId, 'React برای چه استفاده می‌شود؟', 'برای ساخت رابط‌های کاربری مبتنی بر کامپوننت.', now + 1),
    makeSampleCard('card-sample-3', sampleDeckId, 'TypeScript چه چیزی به JavaScript اضافه می‌کند؟', 'سیستم نوع ایستا برای تشخیص زودهنگام خطاها.', now + 2),
    makeSampleCard('card-sample-4', sampleDeckId, 'در CSS، Flexbox برای چیست؟', 'برای چیدمان و توزیع فضای عناصر در یک محور یا دو محور.', now + 3),
    makeSampleCard('card-sample-5', sampleDeckId, 'پایتخت ایران {{تهران}} است.', 'تهران', now + 4, 'cloze'),
  ]

  return {
    version: 1,
    decks: [{
      id: sampleDeckId,
      name: 'مبانی برنامه‌نویسی',
      description: 'چند کارت نمونه برای آشنایی با برنامه.',
      createdAt: now,
      updatedAt: now,
    }],
    cards: sampleCards,
    reviews: [],
    settings: { intervalUnit: 'days', timedMode: false, cardTimeLimitSeconds: 15 },
    activeSession: null,
  }
}

function makeSampleCard(
  id: string,
  deckId: string,
  question: string,
  answer: string,
  createdAt: number,
  kind: Flashcard['kind'] = 'basic',
): Flashcard {
  return {
    id, deckId, kind, question, answer,
    box: 1,
    dueAt: now,
    createdAt,
    updatedAt: createdAt,
    lastReviewedAt: null,
    reviewCount: 0,
    correctCount: 0,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isDeck(value: unknown): value is Deck {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.description === 'string'
    && typeof value.createdAt === 'number'
    && typeof value.updatedAt === 'number'
}

function isFlashcard(value: unknown): value is Flashcard {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.deckId === 'string'
    && (value.kind === 'basic' || value.kind === 'cloze')
    && typeof value.question === 'string'
    && typeof value.answer === 'string'
    && typeof value.box === 'number' && isBoxNumber(value.box)
    && typeof value.dueAt === 'number'
    && typeof value.createdAt === 'number'
    && typeof value.updatedAt === 'number'
    && (typeof value.lastReviewedAt === 'number' || value.lastReviewedAt === null)
    && typeof value.reviewCount === 'number'
    && typeof value.correctCount === 'number'
}

function isReviewRecord(value: unknown): value is ReviewRecord {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.sessionId === 'string'
    && typeof value.cardId === 'string'
    && typeof value.deckId === 'string'
    && typeof value.known === 'boolean'
    && typeof value.timedOut === 'boolean'
    && typeof value.fromBox === 'number' && isBoxNumber(value.fromBox)
    && typeof value.toBox === 'number' && isBoxNumber(value.toBox)
    && typeof value.reviewedAt === 'number'
}

function isSettings(value: unknown): value is Settings {
  if (!isRecord(value)) return false
  return (value.intervalUnit === 'days' || value.intervalUnit === 'minutes')
    && typeof value.timedMode === 'boolean'
    && typeof value.cardTimeLimitSeconds === 'number'
    && value.cardTimeLimitSeconds >= 5
    && value.cardTimeLimitSeconds <= 120
}

function isStudySession(value: unknown): value is StudySession {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && (typeof value.deckId === 'string' || value.deckId === null)
    && Array.isArray(value.queue) && value.queue.every((item) => typeof item === 'string')
    && typeof value.index === 'number'
    && typeof value.startedAt === 'number'
    && (typeof value.completedAt === 'number' || value.completedAt === null)
    && typeof value.correctCount === 'number'
    && typeof value.incorrectCount === 'number'
    && typeof value.changedBoxes === 'number'
    && typeof value.timed === 'boolean'
    && typeof value.revealed === 'boolean'
    && (typeof value.deadlineAt === 'number' || value.deadlineAt === null)
}

export function validateAppData(value: unknown): value is AppData {
  if (!isRecord(value) || value.version !== 1) return false
  if (!Array.isArray(value.decks) || !value.decks.every(isDeck)) return false
  if (!Array.isArray(value.cards) || !value.cards.every(isFlashcard)) return false
  if (!Array.isArray(value.reviews) || !value.reviews.every(isReviewRecord)) return false
  if (!isSettings(value.settings)) return false
  if (value.activeSession !== null && !isStudySession(value.activeSession)) return false

  const deckIds = new Set((value.decks as Deck[]).map((deck) => deck.id))
  if ((value.cards as Flashcard[]).some((card) => !deckIds.has(card.deckId))) return false
  if ((value.cards as Flashcard[]).some((card) => card.kind === 'cloze' && extractClozeAnswers(card.question).length === 0)) return false
  return true
}

export function loadAppData(): AppData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialData()
    const parsed: unknown = JSON.parse(raw)
    return validateAppData(parsed) ? parsed : createInitialData()
  } catch {
    return createInitialData()
  }
}

export function saveAppData(data: AppData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Storage can be unavailable in restricted browser contexts. Keep the app usable in memory.
  }
}

export function exportAppData(data: AppData): string {
  return JSON.stringify({ ...data, exportedAt: new Date().toISOString(), app: 'Leitner Box' }, null, 2)
}

export function parseImportData(text: string): AppData {
  const parsed: unknown = JSON.parse(text)
  if (!validateAppData(parsed)) {
    throw new Error('ساختار فایل معتبر نیست یا برخی کارت‌ها به مجموعه ناموجود اشاره می‌کنند.')
  }
  return parsed
}
