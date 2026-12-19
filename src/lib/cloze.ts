const CLOZE_PATTERN = /\{\{([^{}]+)\}\}/g

export function extractClozeAnswers(template: string): string[] {
  return Array.from(template.matchAll(CLOZE_PATTERN), (match) => match[1]?.trim() ?? '')
    .filter((answer) => answer.length > 0)
}

export function renderClozeQuestion(template: string): string {
  return template.replace(CLOZE_PATTERN, '________')
}

export function renderClozeAnswer(template: string): string {
  return template.replace(CLOZE_PATTERN, '$1')
}

export function hasValidCloze(template: string): boolean {
  return extractClozeAnswers(template).length > 0 && !template.includes('{{}}')
}

export function normalizeAnswer(value: string): string {
  return value
    .trim()
    .toLocaleLowerCase('fa-IR')
    .replace(/[\u200c\s]+/g, ' ')
    .replace(/[.,،؛:!?؟]/g, '')
}

export function compareAnswers(userAnswer: string, correctAnswer: string): boolean {
  return normalizeAnswer(userAnswer) === normalizeAnswer(correctAnswer)
}
