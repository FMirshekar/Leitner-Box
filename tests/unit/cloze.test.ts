import { describe, expect, it } from 'vitest'
import {
  compareAnswers,
  extractClozeAnswers,
  hasValidCloze,
  normalizeAnswer,
  renderClozeAnswer,
  renderClozeQuestion,
} from '../../src/lib/cloze'

describe('Cloze cards', () => {
  it('extracts one or more hidden answers in order', () => {
    expect(extractClozeAnswers('پایتخت {{ایران}} {{تهران}} است.')).toEqual(['ایران', 'تهران'])
  })

  it('hides each answer in the question view', () => {
    expect(renderClozeQuestion('پایتخت {{ایران}} {{تهران}} است.')).toBe('پایتخت ________ ________ است.')
  })

  it('reveals the original answer text', () => {
    expect(renderClozeAnswer('پایتخت {{ایران}} {{تهران}} است.')).toBe('پایتخت ایران تهران است.')
  })

  it('requires at least one non-empty cloze answer', () => {
    expect(hasValidCloze('Capital is {{Tokyo}}.')).toBe(true)
    expect(hasValidCloze('There is no blank here.')).toBe(false)
    expect(hasValidCloze('Empty {{}} blank.')).toBe(false)
  })

  it('normalizes whitespace, case and common punctuation', () => {
    expect(normalizeAnswer('  HELLO،   WORLD! ')).toBe('hello world')
    expect(compareAnswers('  Tehran ', 'tehran')).toBe(true)
  })

  it('does not accept a genuinely different answer', () => {
    expect(compareAnswers('Paris', 'London')).toBe(false)
  })
})
