import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const extensions = new Set(['.ts', '.tsx'])
const forbidden = [
  { pattern: /\bany\b/g, label: 'استفاده از any' },
  { pattern: /@ts-ignore|@ts-nocheck/g, label: 'دستور غیرفعال‌سازی بررسی TypeScript' },
]

async function collect(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await collect(path))
    else if ([...extensions].some((extension) => entry.name.endsWith(extension))) files.push(path)
  }
  return files
}

const violations = []
for (const file of await collect(root)) {
  const source = await readFile(file, 'utf8')
  for (const rule of forbidden) {
    rule.pattern.lastIndex = 0
    for (const match of source.matchAll(rule.pattern)) {
      const line = source.slice(0, match.index).split('\n').length
      violations.push(`${relative(root, file)}:${line} — ${rule.label}`)
    }
  }
}

if (violations.length) {
  console.error('خطا: موارد زیر باید اصلاح شوند:')
  for (const violation of violations) console.error(`  ${violation}`)
  process.exitCode = 1
} else {
  console.log('OK: هیچ any یا دستور @ts-ignore/@ts-nocheck در کد src پیدا نشد.')
}
