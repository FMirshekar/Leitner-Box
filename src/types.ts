export type BoxNumber = 1 | 2 | 3 | 4 | 5
export type CardKind = 'basic' | 'cloze'
export type IntervalUnit = 'days' | 'minutes'
export type ReviewMode = 'normal' | 'timed'

export interface Deck {
  id: string
  name: string
  description: string
  createdAt: number
  updatedAt: number
}

export interface Flashcard {
  id: string
  deckId: string
  kind: CardKind
  question: string
  answer: string
  box: BoxNumber
  dueAt: number
  createdAt: number
  updatedAt: number
  lastReviewedAt: number | null
  reviewCount: number
  correctCount: number
}

export interface ReviewRecord {
  id: string
  sessionId: string
  cardId: string
  deckId: string
  known: boolean
  timedOut: boolean
  fromBox: BoxNumber
  toBox: BoxNumber
  reviewedAt: number
}

export interface StudySession {
  id: string
  deckId: string | null
  queue: string[]
  index: number
  startedAt: number
  completedAt: number | null
  correctCount: number
  incorrectCount: number
  changedBoxes: number
  timed: boolean
  revealed: boolean
  deadlineAt: number | null
}

export interface Settings {
  intervalUnit: IntervalUnit
  timedMode: boolean
  cardTimeLimitSeconds: number
}

export interface AppData {
  version: 1
  decks: Deck[]
  cards: Flashcard[]
  reviews: ReviewRecord[]
  settings: Settings
  activeSession: StudySession | null
}

export type ViewName = 'dashboard' | 'decks' | 'all-cards' | 'study' | 'history' | 'settings' | 'quiz'
export type ReviewFilter = 'all' | 'due' | 'not-due'
