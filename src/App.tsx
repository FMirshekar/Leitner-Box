import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { compareAnswers, extractClozeAnswers, hasValidCloze, renderClozeAnswer, renderClozeQuestion } from './lib/cloze'
import { getBoxCounts, getNextBox, getNextDueAt, getNextDueDate, isDue, sortByDueDate } from './lib/leitner'
import { exportAppData, loadAppData, parseImportData, saveAppData } from './lib/storage'
import type { AppData, BoxNumber, Deck, Flashcard, ReviewFilter, ReviewRecord, Settings, StudySession, ViewName } from './types'

const BOX_META: Record<BoxNumber, { title: string; color: string; short: string }> = {
  1: { title: 'جعبه اول', color: '#64748b', short: '۱' },
  2: { title: 'جعبه دوم', color: '#0d9488', short: '۲' },
  3: { title: 'جعبه سوم', color: '#4f73d9', short: '۳' },
  4: { title: 'جعبه چهارم', color: '#9364ca', short: '۴' },
  5: { title: 'جعبه پنجم', color: '#d18a35', short: '۵' },
}

const NAV_ITEMS: Array<{ id: ViewName; label: string; icon: string }> = [
  { id: 'dashboard', label: 'نمای کلی', icon: '⌂' },
  { id: 'decks', label: 'مجموعه‌ها', icon: '▤' },
  { id: 'all-cards', label: 'همه کارت‌ها', icon: '▧' },
  { id: 'study', label: 'جلسه مطالعه', icon: '◷' },
  { id: 'history', label: 'تاریخچه', icon: '↺' },
  { id: 'settings', label: 'تنظیمات', icon: '⚙' },
]

interface DeckFormState {
  id?: string
  name: string
  description: string
}

interface CardFormState {
  id?: string
  deckId: string
  kind: Flashcard['kind']
  question: string
  answer: string
}

interface QuizState {
  deckId: string
  cardIds: string[]
  index: number
  responses: Array<{ cardId: string; answer: string; correct: boolean }>
  input: string
  checked: boolean
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function cloneData(data: AppData): AppData {
  return {
    ...data,
    decks: data.decks.map((deck) => ({ ...deck })),
    cards: data.cards.map((card) => ({ ...card })),
    reviews: data.reviews.map((review) => ({ ...review })),
    settings: { ...data.settings },
    activeSession: data.activeSession ? { ...data.activeSession, queue: [...data.activeSession.queue] } : null,
  }
}

function formatDateTime(timestamp: number): string {
  return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(timestamp))
}

function formatRelativeDue(timestamp: number, now = Date.now()): string {
  const diff = timestamp - now
  if (diff <= 0) return 'آماده مرور'
  const minutes = Math.ceil(diff / 60000)
  if (minutes < 60) return `${minutes} دقیقه دیگر`
  const hours = Math.ceil(minutes / 60)
  if (hours < 24) return `${hours} ساعت دیگر`
  const days = Math.ceil(hours / 24)
  return `${days} روز دیگر`
}

function cardPrompt(card: Flashcard): string {
  return card.kind === 'cloze' ? renderClozeQuestion(card.question) : card.question
}

function cardSolution(card: Flashcard): string {
  return card.kind === 'cloze' ? renderClozeAnswer(card.question) : card.answer
}

function quizExpectedAnswer(card: Flashcard): string {
  return card.kind === 'cloze' ? extractClozeAnswers(card.question).join('، ') : card.answer
}

function App() {
  const [data, setData] = useState<AppData>(() => {
    const loaded = loadAppData()
    if (loaded.activeSession && loaded.activeSession.timed && loaded.activeSession.completedAt === null) {
      loaded.activeSession.deadlineAt = Date.now() + loaded.settings.cardTimeLimitSeconds * 1000
    }
    return loaded
  })
  const [activeView, setActiveView] = useState<ViewName>(() => data.activeSession ? 'study' : 'dashboard')
  const [toast, setToast] = useState('')
  const [deckModalOpen, setDeckModalOpen] = useState(false)
  const [cardModalOpen, setCardModalOpen] = useState(false)
  const [deckForm, setDeckForm] = useState<DeckFormState>({ name: '', description: '' })
  const [cardForm, setCardForm] = useState<CardFormState>({ deckId: data.decks[0]?.id ?? '', kind: 'basic', question: '', answer: '' })
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null)
  const [searchText, setSearchText] = useState('')
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all')
  const [deckFilter, setDeckFilter] = useState('all')
  const [remainingSeconds, setRemainingSeconds] = useState(15)
  const [undoStack, setUndoStack] = useState<AppData[]>([])
  const [redoStack, setRedoStack] = useState<AppData[]>([])
  const [quizState, setQuizState] = useState<QuizState | null>(null)
  const [importError, setImportError] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const sessionRef = useRef<StudySession | null>(data.activeSession)
  const answerHandlerRef = useRef<(known: boolean, timedOut?: boolean) => void>(() => undefined)
  const answerLockedRef = useRef(false)

  useEffect(() => {
    saveAppData(data)
    sessionRef.current = data.activeSession
  }, [data])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 2800)
    return () => window.clearTimeout(timeout)
  }, [toast])

  const now = Date.now()
  const dueCards = useMemo(() => data.cards.filter((card) => isDue(card, now)), [data.cards, now])
  const dueByDeck = useMemo(() => {
    const counts = new Map<string, number>()
    for (const card of dueCards) counts.set(card.deckId, (counts.get(card.deckId) ?? 0) + 1)
    return counts
  }, [dueCards])
  const boxCounts = useMemo(() => getBoxCounts(data.cards), [data.cards])
  const currentDeck = selectedDeckId ? data.decks.find((deck) => deck.id === selectedDeckId) ?? null : null
  const activeSession = data.activeSession
  const activeCardId = activeSession?.queue[activeSession.index]
  const activeCard = activeCardId ? data.cards.find((card) => card.id === activeCardId) ?? null : null
  const sessionComplete = Boolean(activeSession && activeSession.completedAt !== null)

  const handleAnswer = (known: boolean, timedOut = false) => {
    const session = data.activeSession
    if (!session || session.completedAt !== null || answerLockedRef.current) return
    const cardId = session.queue[session.index]
    const card = data.cards.find((item) => item.id === cardId)
    if (!card) {
      setData((previous) => ({
        ...previous,
        activeSession: previous.activeSession ? {
          ...previous.activeSession,
          index: previous.activeSession.index + 1,
          completedAt: previous.activeSession.index + 1 >= previous.activeSession.queue.length ? Date.now() : null,
        } : null,
      }))
      return
    }

    answerLockedRef.current = true
    setUndoStack((previous) => [...previous.slice(-19), cloneData(data)])
    setRedoStack([])
    const reviewedAt = Date.now()
    const wasKnown = known && !timedOut
    const nextBox = getNextBox(card.box, wasKnown)
    const updatedCard: Flashcard = {
      ...card,
      box: nextBox,
      dueAt: getNextDueAt(nextBox, reviewedAt, data.settings.intervalUnit),
      updatedAt: reviewedAt,
      lastReviewedAt: reviewedAt,
      reviewCount: card.reviewCount + 1,
      correctCount: card.correctCount + (wasKnown ? 1 : 0),
    }
    const nextIndex = session.index + 1
    const isLastCard = nextIndex >= session.queue.length
    const review: ReviewRecord = {
      id: uid('review'),
      sessionId: session.id,
      cardId: card.id,
      deckId: card.deckId,
      known: wasKnown,
      timedOut,
      fromBox: card.box,
      toBox: nextBox,
      reviewedAt,
    }
    const nextSession: StudySession = {
      ...session,
      index: nextIndex,
      correctCount: session.correctCount + (wasKnown ? 1 : 0),
      incorrectCount: session.incorrectCount + (wasKnown ? 0 : 1),
      changedBoxes: session.changedBoxes + (card.box !== nextBox ? 1 : 0),
      revealed: false,
      deadlineAt: !isLastCard && session.timed ? reviewedAt + data.settings.cardTimeLimitSeconds * 1000 : null,
      completedAt: isLastCard ? reviewedAt : null,
    }
    setData((previous) => ({
      ...previous,
      cards: previous.cards.map((item) => item.id === updatedCard.id ? updatedCard : item),
      reviews: [...previous.reviews, review],
      activeSession: nextSession,
    }))
    setRemainingSeconds(data.settings.cardTimeLimitSeconds)
    window.setTimeout(() => { answerLockedRef.current = false }, 0)
  }
  answerHandlerRef.current = handleAnswer

  useEffect(() => {
    const session = data.activeSession
    if (!session || !session.timed || session.completedAt !== null || session.deadlineAt === null) {
      setRemainingSeconds(data.settings.cardTimeLimitSeconds)
      return
    }
    const updateCountdown = () => {
      const latest = sessionRef.current
      if (!latest || latest.completedAt !== null || latest.deadlineAt === null) return
      const remaining = Math.max(0, Math.ceil((latest.deadlineAt - Date.now()) / 1000))
      setRemainingSeconds(remaining)
      if (latest.deadlineAt <= Date.now()) answerHandlerRef.current(false, true)
    }
    updateCountdown()
    const interval = window.setInterval(updateCountdown, 200)
    return () => window.clearInterval(interval)
  }, [data.activeSession?.id, data.activeSession?.index, data.activeSession?.timed, data.activeSession?.deadlineAt, data.activeSession?.completedAt, data.settings.cardTimeLimitSeconds])

  function notify(message: string) {
    setToast(message)
  }

  function openNewDeck() {
    setDeckForm({ name: '', description: '' })
    setDeckModalOpen(true)
  }

  function openEditDeck(deck: Deck) {
    setDeckForm({ id: deck.id, name: deck.name, description: deck.description })
    setDeckModalOpen(true)
  }

  function saveDeck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = deckForm.name.trim()
    if (!name) {
      notify('نام مجموعه نمی‌تواند خالی باشد.')
      return
    }
    const duplicate = data.decks.some((deck) => deck.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase() && deck.id !== deckForm.id)
    if (duplicate) {
      notify('مجموعه‌ای با این نام از قبل وجود دارد.')
      return
    }
    const timestamp = Date.now()
    if (deckForm.id) {
      setData((previous) => ({
        ...previous,
        decks: previous.decks.map((deck) => deck.id === deckForm.id
          ? { ...deck, name, description: deckForm.description.trim(), updatedAt: timestamp }
          : deck),
      }))
      notify('مجموعه ویرایش شد.')
    } else {
      const deck: Deck = { id: uid('deck'), name, description: deckForm.description.trim(), createdAt: timestamp, updatedAt: timestamp }
      setData((previous) => ({ ...previous, decks: [...previous.decks, deck] }))
      setSelectedDeckId(deck.id)
      notify('مجموعه جدید ساخته شد.')
    }
    setDeckModalOpen(false)
  }

  function deleteDeck(deck: Deck) {
    const relatedCards = data.cards.filter((card) => card.deckId === deck.id).length
    const accepted = window.confirm(`مجموعه «${deck.name}» و ${relatedCards} کارت وابسته حذف شود؟`)
    if (!accepted) return
    setData((previous) => ({
      ...previous,
      decks: previous.decks.filter((item) => item.id !== deck.id),
      cards: previous.cards.filter((card) => card.deckId !== deck.id),
      reviews: previous.reviews.filter((review) => review.deckId !== deck.id),
      activeSession: previous.activeSession?.deckId === deck.id ? null : previous.activeSession,
    }))
    if (selectedDeckId === deck.id) setSelectedDeckId(null)
    notify('مجموعه حذف شد.')
  }

  function openNewCard(deckId?: string) {
    const targetDeck = deckId ?? selectedDeckId ?? data.decks[0]?.id ?? ''
    setCardForm({ deckId: targetDeck, kind: 'basic', question: '', answer: '' })
    setCardModalOpen(true)
  }

  function openEditCard(card: Flashcard) {
    setCardForm({ id: card.id, deckId: card.deckId, kind: card.kind, question: card.question, answer: card.answer })
    setCardModalOpen(true)
  }

  function saveCard(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const question = cardForm.question.trim()
    let answer = cardForm.answer.trim()
    if (!cardForm.deckId || !data.decks.some((deck) => deck.id === cardForm.deckId)) {
      notify('ابتدا یک مجموعه معتبر انتخاب کن.')
      return
    }
    if (!question) {
      notify('صورت سؤال نمی‌تواند خالی باشد.')
      return
    }
    if (cardForm.kind === 'cloze') {
      if (!hasValidCloze(question)) {
        notify('برای کارت جای خالی، پاسخ را بین دو آکولاد قرار بده؛ مانند {{تهران}}.')
        return
      }
      answer = extractClozeAnswers(question).join('، ')
    } else if (!answer) {
      notify('پاسخ کارت نمی‌تواند خالی باشد.')
      return
    }

    const timestamp = Date.now()
    if (cardForm.id) {
      setData((previous) => ({
        ...previous,
        cards: previous.cards.map((card) => card.id === cardForm.id
          ? { ...card, deckId: cardForm.deckId, kind: cardForm.kind, question, answer, updatedAt: timestamp }
          : card),
      }))
      notify('کارت ویرایش شد؛ وضعیت مرور آن حفظ شد.')
    } else {
      const card: Flashcard = {
        id: uid('card'), deckId: cardForm.deckId, kind: cardForm.kind, question, answer,
        box: 1, dueAt: timestamp, createdAt: timestamp, updatedAt: timestamp,
        lastReviewedAt: null, reviewCount: 0, correctCount: 0,
      }
      setData((previous) => ({ ...previous, cards: [...previous.cards, card] }))
      notify('فلش‌کارت جدید در جعبه اول ساخته شد.')
    }
    setCardModalOpen(false)
  }

  function deleteCard(card: Flashcard) {
    if (!window.confirm('این فلش‌کارت حذف شود؟')) return
    setData((previous) => ({
      ...previous,
      cards: previous.cards.filter((item) => item.id !== card.id),
      reviews: previous.reviews.filter((review) => review.cardId !== card.id),
      activeSession: previous.activeSession ? {
        ...previous.activeSession,
        queue: previous.activeSession.queue.filter((id) => id !== card.id),
        index: Math.min(previous.activeSession.index, Math.max(0, previous.activeSession.queue.filter((id) => id !== card.id).length - 1)),
      } : null,
    }))
    notify('کارت حذف شد.')
  }

  function startSession(deckId: string | null = null, includeAll = false, timed = data.settings.timedMode) {
    const pool = data.cards.filter((card) => (deckId === null || card.deckId === deckId) && (includeAll || isDue(card)))
    const queue = sortByDueDate(pool).map((card) => card.id)
    if (queue.length === 0) {
      notify(includeAll ? 'در این مجموعه کارتی وجود ندارد.' : 'در حال حاضر کارت سررسیدشده‌ای برای مرور وجود ندارد.')
      return
    }
    const timestamp = Date.now()
    const session: StudySession = {
      id: uid('session'), deckId, queue, index: 0, startedAt: timestamp,
      completedAt: null, correctCount: 0, incorrectCount: 0, changedBoxes: 0,
      timed, revealed: false,
      deadlineAt: timed ? timestamp + data.settings.cardTimeLimitSeconds * 1000 : null,
    }
    answerLockedRef.current = false
    setUndoStack([])
    setRedoStack([])
    setData((previous) => ({ ...previous, activeSession: session }))
    setActiveView('study')
    setRemainingSeconds(data.settings.cardTimeLimitSeconds)
  }

  function revealAnswer() {
    if (!data.activeSession || data.activeSession.completedAt !== null) return
    setData((previous) => previous.activeSession
      ? { ...previous, activeSession: { ...previous.activeSession, revealed: true } }
      : previous)
  }

  function undoAnswer() {
    const previous = undoStack[undoStack.length - 1]
    if (!previous) return
    setRedoStack((stack) => [...stack, cloneData(data)])
    setUndoStack((stack) => stack.slice(0, -1))
    setData(cloneData(previous))
    answerLockedRef.current = false
    notify('آخرین پاسخ بازگردانی شد.')
  }

  function redoAnswer() {
    const next = redoStack[redoStack.length - 1]
    if (!next) return
    setUndoStack((stack) => [...stack, cloneData(data)])
    setRedoStack((stack) => stack.slice(0, -1))
    setData(cloneData(next))
    answerLockedRef.current = false
    notify('پاسخ دوباره اعمال شد.')
  }

  function stopSession() {
    if (!data.activeSession) return
    const unanswered = data.activeSession.queue.length - data.activeSession.index
    const accepted = window.confirm(`جلسه پایان یابد؟ ${unanswered} کارت پاسخ‌داده‌نشده بدون تغییر باقی می‌مانند.`)
    if (!accepted) return
    setData((previous) => ({ ...previous, activeSession: null }))
    setUndoStack([])
    setRedoStack([])
    setActiveView('dashboard')
  }

  function startQuiz(deckId: string) {
    const cards = data.cards.filter((card) => card.deckId === deckId)
    if (cards.length === 0) {
      notify('این مجموعه کارتی برای آزمون ندارد.')
      return
    }
    setQuizState({ deckId, cardIds: cards.map((card) => card.id), index: 0, responses: [], input: '', checked: false })
    setActiveView('quiz')
  }

  function checkQuizAnswer() {
    if (!quizState || quizState.checked) return
    const cardId = quizState.cardIds[quizState.index]
    const card = data.cards.find((item) => item.id === cardId)
    if (!card) return
    const correct = compareAnswers(quizState.input, quizExpectedAnswer(card))
    setQuizState((previous) => previous ? {
      ...previous,
      checked: true,
      responses: [...previous.responses, { cardId, answer: previous.input, correct }],
    } : null)
  }

  function nextQuizCard() {
    setQuizState((previous) => previous ? { ...previous, index: previous.index + 1, input: '', checked: false } : null)
  }

  function changeSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    setData((previous) => ({ ...previous, settings: { ...previous.settings, [key]: value } }))
  }

  function downloadBackup() {
    const blob = new Blob([exportAppData(data)], { type: 'application/json;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `leitner-backup-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    URL.revokeObjectURL(url)
    notify('فایل پشتیبان آماده شد.')
  }

  async function importBackup(event: FormEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    setImportError('')
    try {
      const imported = parseImportData(await file.text())
      setData(imported)
      setSelectedDeckId(null)
      setActiveView('dashboard')
      setUndoStack([])
      setRedoStack([])
      notify('اطلاعات با موفقیت وارد شد.')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'فایل انتخاب‌شده قابل خواندن نیست.'
      setImportError(message)
      notify('ورود اطلاعات ناموفق بود؛ داده‌های فعلی تغییر نکردند.')
    } finally {
      input.value = ''
    }
  }

  const filteredCards = useMemo(() => {
    const normalized = searchText.trim().toLocaleLowerCase('fa-IR')
    return data.cards.filter((card) => {
      const matchesText = !normalized || `${card.question} ${card.answer}`.toLocaleLowerCase('fa-IR').includes(normalized)
      const matchesDeck = deckFilter === 'all' || card.deckId === deckFilter
      const due = isDue(card)
      const matchesStatus = reviewFilter === 'all' || (reviewFilter === 'due' ? due : !due)
      return matchesText && matchesDeck && matchesStatus
    })
  }, [data.cards, searchText, deckFilter, reviewFilter])

  function renderDashboard(): ReactNode {
    const nextDue = getNextDueDate(data.cards)
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)
    const reviewsToday = data.reviews.filter((review) => review.reviewedAt >= todayStart.getTime()).length
    const mastery = data.cards.length === 0 ? 0 : Math.round((data.cards.reduce((sum, card) => sum + card.correctCount, 0) / Math.max(1, data.cards.reduce((sum, card) => sum + card.reviewCount, 0))) * 100)
    return (
      <>
        <section className="welcome-panel">
          <div>
            <span className="eyebrow">یادگیری با مرور فاصله‌دار</span>
            <h2>هر روز کمی مرور کن، <em>ماندگارتر یاد بگیر.</em></h2>
            <p>کارت‌ها را در زمان مناسب مرور کن و با پیشرفت در جعبه‌ها، فاصله مرورشان را بیشتر کن.</p>
            <div className="welcome-actions">
              <button className="button button-primary" onClick={() => startSession(null, false)}>شروع مرور امروز <span>←</span></button>
              <button className="button button-ghost" onClick={() => openNewCard()}>＋ ساخت فلش‌کارت</button>
            </div>
          </div>
          <div className="welcome-art" aria-hidden="true">
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="floating-card card-back">Aa</div>
            <div className="floating-card card-front"><span>یادگیری</span><strong>+</strong><small>مرور هوشمند</small></div>
            <div className="spark spark-one">✦</div><div className="spark spark-two">✧</div>
          </div>
        </section>

        <section className="stats-grid">
          <StatCard icon="▧" label="کل فلش‌کارت‌ها" value={data.cards.length.toLocaleString('fa-IR')} note={`${data.decks.length.toLocaleString('fa-IR')} مجموعه`} tone="blue" />
          <StatCard icon="◷" label="آماده مرور" value={dueCards.length.toLocaleString('fa-IR')} note="کارت‌های سررسیدشده" tone="orange" />
          <StatCard icon="✓" label="مرورهای امروز" value={reviewsToday.toLocaleString('fa-IR')} note="پاسخ‌های ثبت‌شده" tone="green" />
          <StatCard icon="↗" label="دقت پاسخ‌ها" value={`${mastery.toLocaleString('fa-IR')}٪`} note="بر اساس مرورهای ثبت‌شده" tone="purple" />
        </section>

        <div className="content-grid dashboard-grid">
          <section className="panel box-overview">
            <div className="section-heading">
              <div><span className="eyebrow">پیشرفت مرور</span><h3>پراکندگی کارت‌ها در جعبه‌ها</h3></div>
              <span className="subtle">۵ مرحله یادگیری</span>
            </div>
            <div className="box-list">
              {([1, 2, 3, 4, 5] as BoxNumber[]).map((box) => {
                const count = boxCounts[box]
                const percent = data.cards.length ? (count / data.cards.length) * 100 : 0
                return (
                  <div className="box-row" key={box}>
                    <div className="box-label"><span className="box-dot" style={{ backgroundColor: BOX_META[box].color }} />{BOX_META[box].title}</div>
                    <div className="progress-track"><span style={{ width: `${percent}%`, backgroundColor: BOX_META[box].color }} /></div>
                    <strong>{count.toLocaleString('fa-IR')}</strong>
                  </div>
                )
              })}
            </div>
            <div className="panel-footnote">هر پاسخ درست کارت را یک جعبه جلو می‌برد؛ پاسخ نادرست آن را به جعبه اول برمی‌گرداند.</div>
          </section>

          <section className="panel due-panel">
            <div className="section-heading">
              <div><span className="eyebrow">برنامه امروز</span><h3>مرورهای پیش رو</h3></div>
              <span className="date-chip">{new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' }).format(new Date())}</span>
            </div>
            {dueCards.length > 0 ? (
              <>
                <div className="due-highlight"><div className="due-icon">◷</div><div><strong>{dueCards.length.toLocaleString('fa-IR')} کارت آماده مرور</strong><small>بهترین زمان برای مرور همین حالاست.</small></div></div>
                <button className="button button-primary button-wide" onClick={() => startSession(null, false)}>مرور کارت‌های امروز</button>
              </>
            ) : (
              <div className="empty-state compact"><div className="empty-icon">☀</div><strong>فعلاً کار سررسیدشده‌ای نداری</strong><p>{nextDue ? `مرور بعدی: ${formatRelativeDue(nextDue)}` : 'با ساخت کارت جدید، اولین مرور را شروع کن.'}</p></div>
            )}
            <div className="quick-links">
              <button onClick={() => setActiveView('decks')}>مشاهده مجموعه‌ها <span>←</span></button>
              <button onClick={() => setActiveView('history')}>تاریخچه فعالیت <span>←</span></button>
            </div>
          </section>
        </div>

        <section className="panel deck-preview-panel">
          <div className="section-heading"><div><span className="eyebrow">کتابخانه تو</span><h3>مجموعه‌های اخیر</h3></div><button className="text-button" onClick={() => setActiveView('decks')}>همه مجموعه‌ها ←</button></div>
          {data.decks.length === 0 ? <EmptyState title="هنوز مجموعه‌ای نساخته‌ای" description="برای مرتب‌کردن کارت‌ها، اولین مجموعه‌ات را بساز." action={<button className="button button-primary" onClick={openNewDeck}>＋ ساخت مجموعه</button>} /> : (
            <div className="deck-grid">
              {data.decks.slice(0, 3).map((deck, index) => <DeckCard key={deck.id} deck={deck} cards={data.cards.filter((card) => card.deckId === deck.id)} dueCount={dueByDeck.get(deck.id) ?? 0} onOpen={() => { setSelectedDeckId(deck.id); setActiveView('decks') }} accent={index} />)}
            </div>
          )}
        </section>
      </>
    )
  }

  function renderDecks(): ReactNode {
    const deckCards = currentDeck ? data.cards.filter((card) => card.deckId === currentDeck.id) : []
    return (
      <>
        <div className="page-toolbar"><div><span className="eyebrow">کتابخانه</span><h2>مجموعه‌های من</h2><p>محتوای مطالعه‌ات را در مجموعه‌های جداگانه مدیریت کن.</p></div><button className="button button-primary" onClick={openNewDeck}>＋ مجموعه جدید</button></div>
        {currentDeck ? (
          <section className="panel deck-detail-panel">
            <div className="back-row"><button className="text-button" onClick={() => setSelectedDeckId(null)}>→ بازگشت به همه مجموعه‌ها</button></div>
            <div className="detail-heading"><div className="deck-avatar large">{currentDeck.name.slice(0, 1)}</div><div className="detail-title"><span className="eyebrow">مجموعه مطالعاتی</span><h3>{currentDeck.name}</h3><p>{currentDeck.description || 'بدون توضیحات'}</p></div><div className="detail-actions"><button className="button button-outline" onClick={() => openEditDeck(currentDeck)}>ویرایش</button><button className="icon-button danger" aria-label="حذف مجموعه" onClick={() => deleteDeck(currentDeck)}>⌫</button></div></div>
            <div className="detail-metrics"><MiniMetric label="کل کارت‌ها" value={deckCards.length} /><MiniMetric label="آماده مرور" value={deckCards.filter((card) => isDue(card)).length} /><MiniMetric label="مرور شده" value={deckCards.filter((card) => card.reviewCount > 0).length} /></div>
            <div className="detail-actions-row"><button className="button button-primary" onClick={() => startSession(currentDeck.id, false)}>مرور کارت‌های سررسیدشده</button><button className="button button-soft" onClick={() => startSession(currentDeck.id, true)}>تمرین همه کارت‌ها</button><button className="button button-outline" onClick={() => startQuiz(currentDeck.id)}>آزمون نوشتاری</button><button className="button button-ghost" onClick={() => openNewCard(currentDeck.id)}>＋ افزودن کارت</button></div>
            <CardTable cards={deckCards} decks={data.decks} onEdit={openEditCard} onDelete={deleteCard} />
          </section>
        ) : (
          data.decks.length === 0 ? <EmptyState title="اولین مجموعه‌ات را بساز" description="هر مجموعه می‌تواند چندین فلش‌کارت داشته باشد." action={<button className="button button-primary" onClick={openNewDeck}>＋ ساخت مجموعه</button>} /> : (
            <div className="deck-grid deck-grid-large">
              {data.decks.map((deck, index) => <DeckCard key={deck.id} deck={deck} cards={data.cards.filter((card) => card.deckId === deck.id)} dueCount={dueByDeck.get(deck.id) ?? 0} onOpen={() => setSelectedDeckId(deck.id)} accent={index} onEdit={() => openEditDeck(deck)} onDelete={() => deleteDeck(deck)} />)}
            </div>
          )
        )}
      </>
    )
  }

  function renderAllCards(): ReactNode {
    return (
      <>
        <div className="page-toolbar"><div><span className="eyebrow">بانک فلش‌کارت‌ها</span><h2>همه کارت‌ها</h2><p>در متن سؤال و پاسخ جست‌وجو کن یا کارت‌ها را بر اساس وضعیت مرور فیلتر کن.</p></div><button className="button button-primary" onClick={() => openNewCard()}>＋ کارت جدید</button></div>
        <section className="panel cards-panel">
          <div className="filter-row">
            <label className="search-field"><span>⌕</span><input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="جست‌وجو در سؤال یا پاسخ..." /></label>
            <select value={deckFilter} onChange={(event) => setDeckFilter(event.target.value)} aria-label="فیلتر مجموعه"><option value="all">همه مجموعه‌ها</option>{data.decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select>
            <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as ReviewFilter)} aria-label="فیلتر وضعیت مرور"><option value="all">همه وضعیت‌ها</option><option value="due">آماده مرور</option><option value="not-due">هنوز سررسید نشده</option></select>
          </div>
          <div className="results-line"><span>{filteredCards.length.toLocaleString('fa-IR')} کارت پیدا شد</span><button className="text-button" onClick={() => { setSearchText(''); setDeckFilter('all'); setReviewFilter('all') }}>پاک‌کردن فیلترها</button></div>
          <CardTable cards={filteredCards} decks={data.decks} onEdit={openEditCard} onDelete={deleteCard} />
        </section>
      </>
    )
  }

  function renderStudy(): ReactNode {
    if (!activeSession) {
      return <EmptyState title="جلسه فعالی وجود ندارد" description="از نمای کلی یا صفحه مجموعه‌ها یک جلسه مرور شروع کن." action={<button className="button button-primary" onClick={() => setActiveView('dashboard')}>بازگشت به نمای کلی</button>} />
    }
    if (sessionComplete) {
      const total = activeSession.correctCount + activeSession.incorrectCount
      const accuracy = total === 0 ? 0 : Math.round((activeSession.correctCount / total) * 100)
      return (
        <section className="panel session-complete">
          <div className="complete-illustration">✓</div><span className="eyebrow">جلسه به پایان رسید</span><h2>آفرین! مرور امروز تمام شد.</h2><p>پاسخ‌ها ذخیره شدند و زمان مرور بعدی کارت‌ها محاسبه شد.</p>
          <div className="result-grid"><MiniMetric label="کل کارت‌ها" value={total} /><MiniMetric label="پاسخ درست" value={activeSession.correctCount} tone="green" /><MiniMetric label="پاسخ نادرست" value={activeSession.incorrectCount} tone="orange" /><MiniMetric label="درصد موفقیت" value={`${accuracy}٪`} tone="blue" /></div>
          <div className="complete-footnote">{activeSession.changedBoxes.toLocaleString('fa-IR')} کارت جعبه خود را تغییر دادند.</div>
          <div className="welcome-actions centered"><button className="button button-primary" onClick={() => { setData((previous) => ({ ...previous, activeSession: null })); setActiveView('dashboard') }}>بازگشت به خانه</button><button className="button button-outline" onClick={() => setActiveView('history')}>مشاهده تاریخچه</button></div>
        </section>
      )
    }
    if (!activeCard) return <EmptyState title="کارت فعلی پیدا نشد" description="ممکن است کارت در زمان جلسه حذف شده باشد." action={<button className="button button-primary" onClick={stopSession}>پایان جلسه</button>} />
    const progress = Math.min(100, (activeSession.index / activeSession.queue.length) * 100)
    const deckName = activeSession.deckId ? data.decks.find((deck) => deck.id === activeSession.deckId)?.name ?? 'مجموعه حذف‌شده' : 'مرور همه مجموعه‌ها'
    return (
      <div className="study-layout">
        <div className="study-topline"><button className="text-button" onClick={stopSession}>× خروج از جلسه</button><div className="study-session-name"><span className="eyebrow">جلسه مطالعه</span><strong>{deckName}</strong></div><div className="study-count">{(activeSession.index + 1).toLocaleString('fa-IR')} <span>/</span> {activeSession.queue.length.toLocaleString('fa-IR')}</div></div>
        <div className="study-progress"><span style={{ width: `${progress}%` }} /></div>
        <div className="study-meta-row"><span>درست: <strong className="green-text">{activeSession.correctCount.toLocaleString('fa-IR')}</strong></span><span>نیاز به مرور: <strong className="orange-text">{activeSession.incorrectCount.toLocaleString('fa-IR')}</strong></span><div className="study-tools"><button className="icon-button" disabled={undoStack.length === 0} onClick={undoAnswer} title="بازگردانی پاسخ">↶</button><button className="icon-button" disabled={redoStack.length === 0} onClick={redoAnswer} title="اعمال دوباره پاسخ">↷</button></div></div>
        <section className="flashcard-stage">
          <div className="flashcard-top"><span className="box-pill" style={{ color: BOX_META[activeCard.box].color, backgroundColor: `${BOX_META[activeCard.box].color}16` }}>{BOX_META[activeCard.box].title}</span>{activeCard.kind === 'cloze' && <span className="kind-pill">جای خالی</span>}{activeSession.timed && <span className={`timer-pill ${remainingSeconds <= 5 ? 'timer-danger' : ''}`}>◷ {remainingSeconds.toLocaleString('fa-IR')} ثانیه</span>}</div>
          <div className="flashcard-content"><span className="card-side-label">{activeSession.revealed ? 'پاسخ' : 'سؤال'}</span><h2>{activeSession.revealed ? cardSolution(activeCard) : cardPrompt(activeCard)}</h2>{!activeSession.revealed && <p>برای دیدن پاسخ، دکمه زیر را بزن.</p>}</div>
          {!activeSession.revealed ? <button className="button button-primary reveal-button" onClick={revealAnswer}>نمایش پاسخ <span>↓</span></button> : <div className="answer-actions"><p>چقدر به پاسخ مسلط بودی؟</p><div><button className="button button-outline wrong-button" onClick={() => handleAnswer(false)}>بلد نبودم <span>×</span></button><button className="button button-primary correct-button" onClick={() => handleAnswer(true)}>بلد بودم <span>✓</span></button></div></div>}
          <div className="flashcard-bottom"><span>پاسخ درست کارت را به جعبه بعدی می‌برد.</span><span>پاسخ نادرست ← جعبه اول</span></div>
        </section>
        <div className="study-footnote">با بارگذاری دوباره صفحه، جلسه از همین کارت و با پاسخ‌های ثبت‌شده ادامه پیدا می‌کند.</div>
      </div>
    )
  }

  function renderHistory(): ReactNode {
    const sorted = [...data.reviews].sort((a, b) => b.reviewedAt - a.reviewedAt)
    const sessions = new Map<string, ReviewRecord[]>()
    for (const review of sorted) sessions.set(review.sessionId, [...(sessions.get(review.sessionId) ?? []), review])
    return (
      <>
        <div className="page-toolbar"><div><span className="eyebrow">گزارش فعالیت</span><h2>تاریخچه مرور</h2><p>پاسخ‌های گذشته و تغییر جعبه هر کارت را دنبال کن.</p></div><div className="history-total"><strong>{data.reviews.length.toLocaleString('fa-IR')}</strong><span>مرور ثبت‌شده</span></div></div>
        {sorted.length === 0 ? <EmptyState title="هنوز سابقه‌ای ثبت نشده" description="پس از اولین جلسه مطالعه، نتایج مرور در این بخش نمایش داده می‌شوند." action={<button className="button button-primary" onClick={() => startSession(null, false)}>شروع اولین مرور</button>} /> : (
          <div className="history-groups">{Array.from(sessions.entries()).map(([sessionId, reviews]) => {
            const first = reviews[reviews.length - 1]
            const deckName = data.decks.find((deck) => deck.id === first?.deckId)?.name ?? 'مجموعه حذف‌شده'
            const correct = reviews.filter((review) => review.known).length
            return <section className="panel history-group" key={sessionId}><div className="history-group-header"><div><span className="eyebrow">{formatDateTime(first?.reviewedAt ?? Date.now())}</span><h3>{deckName}</h3></div><div className="history-summary"><strong>{correct} / {reviews.length}</strong><span>پاسخ درست</span></div></div><div className="history-list">{reviews.map((review) => {
              const card = data.cards.find((item) => item.id === review.cardId)
              return <div className="history-row" key={review.id}><div className={`history-status ${review.known ? 'is-correct' : 'is-wrong'}`}>{review.known ? '✓' : '×'}</div><div className="history-question"><strong>{card ? cardPrompt(card) : 'کارت حذف‌شده'}</strong><small>{formatDateTime(review.reviewedAt)}{review.timedOut ? ' · پایان زمان' : ''}</small></div><div className="box-change"><span>{BOX_META[review.fromBox].short}</span><b>←</b><span>{BOX_META[review.toBox].short}</span></div></div>
            })}</div></section>
          })}</div>
        )}
      </>
    )
  }

  function renderSettings(): ReactNode {
    return (
      <>
        <div className="page-toolbar"><div><span className="eyebrow">شخصی‌سازی</span><h2>تنظیمات برنامه</h2><p>رفتار مرور و نسخه پشتیبان داده‌ها را مدیریت کن.</p></div></div>
        <div className="settings-grid">
          <section className="panel settings-panel"><div className="settings-heading"><div className="settings-icon">◷</div><div><h3>زمان‌بندی مرور</h3><p>فاصله زمانی انتقال کارت‌ها بین جعبه‌ها</p></div></div>
            <div className="setting-row"><div><strong>واحد فاصله‌ها</strong><small>برای آزمایش سریع می‌توانی دقیقه را انتخاب کنی.</small></div><select value={data.settings.intervalUnit} onChange={(event) => changeSetting('intervalUnit', event.target.value as Settings['intervalUnit'])}><option value="days">روز (حالت واقعی)</option><option value="minutes">دقیقه (حالت آزمایشی)</option></select></div>
            <div className="interval-list">{([1, 2, 3, 4, 5] as BoxNumber[]).map((box) => <div className="interval-item" key={box}><span className="box-dot" style={{ background: BOX_META[box].color }} />{BOX_META[box].title}<strong>{([1, 2, 4, 8, 16][box - 1]).toLocaleString('fa-IR')} {data.settings.intervalUnit === 'days' ? 'روز' : 'دقیقه'}</strong></div>)}</div>
          </section>
          <section className="panel settings-panel"><div className="settings-heading"><div className="settings-icon orange-icon">⌛</div><div><h3>حالت زمان‌دار</h3><p>برای هر کارت زمان مشخصی در نظر بگیر.</p></div></div>
            <div className="setting-row"><div><strong>فعال‌سازی حالت زمان‌دار</strong><small>پس از پایان زمان، پاسخ نادرست ثبت می‌شود.</small></div><label className="switch"><input type="checkbox" checked={data.settings.timedMode} onChange={(event) => changeSetting('timedMode', event.target.checked)} /><span /></label></div>
            <div className="setting-row"><div><strong>زمان هر کارت</strong><small>تایمر از نمایش سؤال شروع می‌شود.</small></div><strong className="fixed-setting">{data.settings.cardTimeLimitSeconds.toLocaleString('fa-IR')} ثانیه</strong></div>
            <p className="small-note">۵ ثانیه پایانی با هشدار رنگی مشخص می‌شود. زمان پیش‌فرض ۱۵ ثانیه است.</p>
          </section>
          <section className="panel settings-panel backup-panel"><div className="settings-heading"><div className="settings-icon purple-icon">⇄</div><div><h3>پشتیبان‌گیری و بازیابی</h3><p>اطلاعات برنامه را به فایل JSON منتقل کن.</p></div></div>
            <div className="backup-actions"><button className="button button-primary" onClick={downloadBackup}>↓ دریافت فایل پشتیبان</button><button className="button button-outline" onClick={() => fileInputRef.current?.click()}>↑ ورود فایل JSON</button><input ref={fileInputRef} type="file" accept="application/json,.json" hidden onChange={importBackup} /></div>
            {importError && <p className="error-message">{importError}</p>}
            <p className="small-note">فایل نامعتبر پذیرفته نمی‌شود و داده‌های فعلی را تغییر نمی‌دهد. تمام اطلاعات فقط در مرورگر تو ذخیره می‌شوند.</p>
          </section>
          <section className="panel settings-panel local-panel"><div className="settings-heading"><div className="settings-icon green-icon">⌂</div><div><h3>ذخیره‌سازی محلی</h3><p>وضعیت نگهداری اطلاعات</p></div></div><div className="local-status"><span className="status-dot" />ذخیره‌سازی خودکار فعال است</div><p className="small-note">مجموعه‌ها، کارت‌ها، تنظیمات و جلسه نیمه‌تمام در LocalStorage مرورگر نگهداری می‌شوند.</p></section>
        </div>
      </>
    )
  }

  function renderQuiz(): ReactNode {
    if (!quizState) return <EmptyState title="آزمونی انتخاب نشده" description="برای یک مجموعه، آزمون نوشتاری را شروع کن." action={<button className="button button-primary" onClick={() => setActiveView('decks')}>انتخاب مجموعه</button>} />
    const deck = data.decks.find((item) => item.id === quizState.deckId)
    if (quizState.index >= quizState.cardIds.length) {
      const correct = quizState.responses.filter((response) => response.correct).length
      return <section className="panel session-complete quiz-complete"><div className="complete-illustration">✎</div><span className="eyebrow">نتیجه آزمون نوشتاری</span><h2>آزمون تمام شد.</h2><p>این آزمون مستقل است و وضعیت جعبه و زمان مرور کارت‌ها را تغییر نداده است.</p><div className="result-grid"><MiniMetric label="کل سؤال‌ها" value={quizState.cardIds.length} /><MiniMetric label="پاسخ درست" value={correct} tone="green" /><MiniMetric label="پاسخ نادرست" value={quizState.responses.length - correct} tone="orange" /><MiniMetric label="درصد موفقیت" value={`${Math.round((correct / quizState.cardIds.length) * 100)}٪`} tone="blue" /></div><div className="quiz-review-list">{quizState.responses.filter((response) => !response.correct).map((response) => { const card = data.cards.find((item) => item.id === response.cardId); return <div className="quiz-mistake" key={response.cardId}><strong>{card ? cardPrompt(card) : 'کارت'}</strong><span>پاسخ تو: {response.answer || 'بدون پاسخ'}</span><em>پاسخ درست: {card ? cardSolution(card) : '—'}</em></div> })}</div><button className="button button-primary" onClick={() => { setQuizState(null); setActiveView('decks') }}>بازگشت به مجموعه‌ها</button></section>
    }
    const cardId = quizState.cardIds[quizState.index]
    const card = data.cards.find((item) => item.id === cardId)
    if (!card) return <EmptyState title="کارت آزمون پیدا نشد" description="این کارت ممکن است حذف شده باشد." action={<button className="button button-primary" onClick={() => setQuizState(null)}>پایان آزمون</button>} />
    const response = quizState.responses[quizState.responses.length - 1]
    return <div className="study-layout quiz-layout"><div className="study-topline"><button className="text-button" onClick={() => { setQuizState(null); setActiveView('decks') }}>× خروج از آزمون</button><div className="study-session-name"><span className="eyebrow">آزمون نوشتاری</span><strong>{deck?.name ?? 'مجموعه'}</strong></div><div className="study-count">{(quizState.index + 1).toLocaleString('fa-IR')} <span>/</span> {quizState.cardIds.length.toLocaleString('fa-IR')}</div></div><div className="study-progress"><span style={{ width: `${(quizState.index / quizState.cardIds.length) * 100}%` }} /></div><section className="flashcard-stage quiz-stage"><div className="flashcard-top"><span className="kind-pill">پاسخ نوشتاری</span><span className="subtle">بدون تغییر جعبه</span></div><div className="flashcard-content"><span className="card-side-label">سؤال</span><h2>{cardPrompt(card)}</h2></div>{!quizState.checked ? <div className="quiz-answer-input"><input value={quizState.input} onChange={(event) => setQuizState((previous) => previous ? { ...previous, input: event.target.value } : null)} onKeyDown={(event) => { if (event.key === 'Enter') checkQuizAnswer() }} placeholder="پاسخت را اینجا بنویس..." autoFocus /><button className="button button-primary" disabled={!quizState.input.trim()} onClick={checkQuizAnswer}>ثبت پاسخ</button></div> : <div className={`quiz-feedback ${response?.correct ? 'feedback-correct' : 'feedback-wrong'}`}><strong>{response?.correct ? '✓ پاسخ درست است' : '× پاسخ درست نیست'}</strong><span>پاسخ صحیح: {cardSolution(card)}</span><button className="button button-primary" onClick={nextQuizCard}>{quizState.index + 1 === quizState.cardIds.length ? 'مشاهده نتیجه' : 'سؤال بعدی ←'}</button></div>}</section></div>
  }

  const titleByView: Record<ViewName, string> = {
    dashboard: 'نمای کلی', decks: 'مجموعه‌ها', 'all-cards': 'همه کارت‌ها', study: 'جلسه مطالعه', history: 'تاریخچه', settings: 'تنظیمات', quiz: 'آزمون نوشتاری',
  }

  return (
    <div className="app-shell" dir="rtl">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><span>ل</span><i /></div><div><strong>لایتنر</strong><small>یادگیری ماندگار</small></div></div>
        <div className="sidebar-label">فضای مطالعه</div>
        <nav className="side-nav" aria-label="منوی اصلی">{NAV_ITEMS.map((item) => <button className={`nav-item ${activeView === item.id ? 'active' : ''}`} key={item.id} onClick={() => setActiveView(item.id)}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.id === 'study' && activeSession && <i className="nav-indicator" />}</button>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-tip"><div className="tip-star">✦</div><strong>یک قدم کوچک هر روز</strong><p>مرور منظم از مطالعه فشرده مؤثرتر است.</p></div><div className="sidebar-credit"><span className="credit-avatar">ل</span><div><strong>فضای شخصی تو</strong><small>ذخیره‌سازی محلی فعال</small></div><span className="status-dot" /></div></div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div className="mobile-brand"><div className="brand-mark small-mark">ل</div><strong>لایتنر</strong></div><div className="breadcrumb"><span>فضای مطالعه</span><b>/</b><strong>{titleByView[activeView]}</strong></div><div className="topbar-actions"><div className="today-chip"><span>◷</span>{new Intl.DateTimeFormat('fa-IR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</div><button className="topbar-avatar" aria-label="نمای کلی" onClick={() => setActiveView('dashboard')}>ل</button></div></header>
        <div className="page-content">
          {activeView === 'dashboard' && renderDashboard()}
          {activeView === 'decks' && renderDecks()}
          {activeView === 'all-cards' && renderAllCards()}
          {activeView === 'study' && renderStudy()}
          {activeView === 'history' && renderHistory()}
          {activeView === 'settings' && renderSettings()}
          {activeView === 'quiz' && renderQuiz()}
        </div>
      </main>

      {deckModalOpen && <Modal title={deckForm.id ? 'ویرایش مجموعه' : 'ساخت مجموعه جدید'} onClose={() => setDeckModalOpen(false)}><form className="form-stack" onSubmit={saveDeck}><label>نام مجموعه<input autoFocus value={deckForm.name} onChange={(event) => setDeckForm((previous) => ({ ...previous, name: event.target.value }))} placeholder="مثلاً زبان انگلیسی" maxLength={60} /></label><label>توضیحات <span className="optional-label">(اختیاری)</span><textarea rows={3} value={deckForm.description} onChange={(event) => setDeckForm((previous) => ({ ...previous, description: event.target.value }))} placeholder="درباره این مجموعه بنویس..." maxLength={180} /></label><div className="modal-actions"><button className="button button-primary" type="submit">ذخیره مجموعه</button><button className="button button-ghost" type="button" onClick={() => setDeckModalOpen(false)}>انصراف</button></div></form></Modal>}

      {cardModalOpen && <Modal title={cardForm.id ? 'ویرایش فلش‌کارت' : 'ساخت فلش‌کارت جدید'} onClose={() => setCardModalOpen(false)} wide><form className="form-stack" onSubmit={saveCard}><label>مجموعه<select value={cardForm.deckId} onChange={(event) => setCardForm((previous) => ({ ...previous, deckId: event.target.value }))}>{data.decks.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}</select></label><div className="form-label">نوع کارت</div><div className="segmented-options"><button type="button" className={cardForm.kind === 'basic' ? 'selected' : ''} onClick={() => setCardForm((previous) => ({ ...previous, kind: 'basic' }))}>سؤال و پاسخ</button><button type="button" className={cardForm.kind === 'cloze' ? 'selected' : ''} onClick={() => setCardForm((previous) => ({ ...previous, kind: 'cloze' }))}>جای خالی (Cloze)</button></div><label>{cardForm.kind === 'cloze' ? 'متن کارت' : 'سؤال'}<textarea autoFocus rows={3} value={cardForm.question} onChange={(event) => setCardForm((previous) => ({ ...previous, question: event.target.value }))} placeholder={cardForm.kind === 'cloze' ? 'پایتخت ایران {{تهران}} است.' : 'سؤال را وارد کن...'} /></label>{cardForm.kind === 'basic' ? <label>پاسخ<textarea rows={3} value={cardForm.answer} onChange={(event) => setCardForm((previous) => ({ ...previous, answer: event.target.value }))} placeholder="پاسخ را وارد کن..." /></label> : <div className="cloze-help"><strong>راهنمای کارت جای خالی</strong><p>هر عبارتی را که بین <code>{'{{'}</code> و <code>{'}}'}</code> قرار بدهی، در سؤال مخفی می‌شود و هنگام نمایش پاسخ آشکار خواهد شد.</p>{hasValidCloze(cardForm.question) && <small>پاسخ استخراج‌شده: {extractClozeAnswers(cardForm.question).join('، ')}</small>}</div>}<div className="modal-actions"><button className="button button-primary" type="submit">ذخیره کارت</button><button className="button button-ghost" type="button" onClick={() => setCardModalOpen(false)}>انصراف</button></div></form></Modal>}

      {toast && <div className="toast-message" role="status"><span>✓</span>{toast}</div>}
    </div>
  )
}

function StatCard({ icon, label, value, note, tone }: { icon: string; label: string; value: string; note: string; tone: string }) {
  return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><div className="stat-copy"><span>{label}</span><strong>{value}</strong><small>{note}</small></div><span className="stat-arrow">↗</span></div>
}

function MiniMetric({ label, value, tone = '' }: { label: string; value: string | number; tone?: string }) {
  return <div className={`mini-metric ${tone}`}><span>{label}</span><strong>{typeof value === 'number' ? value.toLocaleString('fa-IR') : value}</strong></div>
}

function DeckCard({ deck, cards, dueCount, onOpen, accent, onEdit, onDelete }: { deck: Deck; cards: Flashcard[]; dueCount: number; onOpen: () => void; accent: number; onEdit?: () => void; onDelete?: () => void }) {
  const colors = ['blue', 'mint', 'peach', 'lilac']
  return <article className="deck-card"><button className={`deck-card-art ${colors[accent % colors.length]}`} onClick={onOpen} aria-label={`باز کردن ${deck.name}`}><div className="deck-art-lines"><span /><span /><span /></div><div className="deck-art-number">{cards.length.toLocaleString('fa-IR')}<small>کارت</small></div><div className="deck-art-mark">▤</div></button><div className="deck-card-body"><div className="deck-card-title"><button onClick={onOpen}><strong>{deck.name}</strong></button><button className="more-button" onClick={onOpen}>•••</button></div><p>{deck.description || 'بدون توضیحات'}</p><div className="deck-card-footer"><span>{cards.length.toLocaleString('fa-IR')} کارت</span><span className={dueCount ? 'due-text' : ''}>{dueCount.toLocaleString('fa-IR')} آماده مرور</span></div>{(onEdit || onDelete) && <div className="deck-hover-actions">{onEdit && <button onClick={onEdit}>ویرایش</button>}{onDelete && <button onClick={onDelete}>حذف</button>}</div>}</div></article>
}

function CardTable({ cards, decks, onEdit, onDelete }: { cards: Flashcard[]; decks: Deck[]; onEdit: (card: Flashcard) => void; onDelete: (card: Flashcard) => void }) {
  if (cards.length === 0) return <div className="empty-table"><div className="empty-icon">▧</div><strong>کارتی برای نمایش وجود ندارد</strong><p>فیلترها را تغییر بده یا یک فلش‌کارت جدید بساز.</p></div>
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>سؤال</th><th>مجموعه</th><th>جعبه</th><th>مرور بعدی</th><th>عملیات</th></tr></thead><tbody>{cards.map((card) => <tr key={card.id}><td><div className="table-question"><strong>{cardPrompt(card)}</strong>{card.kind === 'cloze' && <span>جای خالی</span>}</div><small className="answer-preview">پاسخ: {cardSolution(card)}</small></td><td>{decks.find((deck) => deck.id === card.deckId)?.name ?? '—'}</td><td><span className="box-pill" style={{ color: BOX_META[card.box].color, backgroundColor: `${BOX_META[card.box].color}16` }}>{BOX_META[card.box].short}</span></td><td><span className={isDue(card) ? 'due-text' : 'subtle'}>{formatRelativeDue(card.dueAt)}</span></td><td><div className="table-actions"><button className="icon-button" title="ویرایش" onClick={() => onEdit(card)}>✎</button><button className="icon-button danger" title="حذف" onClick={() => onDelete(card)}>⌫</button></div></td></tr>)}</tbody></table></div>
}

function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon">✧</div><strong>{title}</strong><p>{description}</p>{action}</div>
}

function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><div className="modal-heading"><h3>{title}</h3><button className="icon-button" onClick={onClose} aria-label="بستن">×</button></div>{children}</section></div>
}

export default App
