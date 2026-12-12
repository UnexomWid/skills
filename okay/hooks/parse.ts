import type { Align, Tab, Worker, WorkerState } from '../types'

export const STALE_MS = 15 * 60 * 1000

export type Parsed = {
  title: string
  agent: string
  parent: string
  done: number
  total: number
  icon: string
  model: string
  now: string
  slow: string
}

const BOX = /^\s*[-*+]\s+\[([ xX])\]/
const FIELDS = [
  ['agent', /^\s*agent\s*:\s*(\S*)\s*$/i],
  ['parent', /^\s*parent\s*:\s*(\S*)\s*$/i],
  ['icon', /^\s*icon\s*:\s*(.*)$/i],
  ['model', /^\s*model\s*:\s*(.*)$/i],
  ['now', /^\s*now\s*:\s*(.*)$/i],
  ['slow', /^\s*slow\s*:\s*(.*)$/i],
] as const
const OLD_PROBLEMS = /^\s*(?:#+\s*)?problems\s*:?\s*$/i
const BULLET_OR_BLANK = /^\s*(?:[-*+]\s.*|[-*+]?)$/

export function parse(text: string, fallbackTitle: string): Parsed {
  const parsed: Parsed = { title: '', agent: '', parent: '', done: 0, total: 0, icon: '', model: '', now: '', slow: '' }
  const found = new Set<string>()
  let isInOldProblems = false

  for (const line of text.split(/\r?\n/)) {
    if (OLD_PROBLEMS.test(line)) {
      isInOldProblems = true
      continue
    }
    if (isInOldProblems && BULLET_OR_BLANK.test(line)) continue
    isInOldProblems = false

    const box = BOX.exec(line)
    if (box) {
      parsed.total += 1
      if (box[1] !== ' ') parsed.done += 1
      continue
    }

    const field = fieldOf(line)
    if (field) {
      if (!found.has(field.key)) {
        found.add(field.key)
        parsed[field.key] = field.value
      }
      continue
    }

    if (parsed.title === '' && line.startsWith('# ')) parsed.title = line.slice(2).trim()
  }

  if (parsed.title === '') parsed.title = fallbackTitle
  return parsed
}

function fieldOf(line: string): { key: (typeof FIELDS)[number][0]; value: string } | undefined {
  for (const [key, pattern] of FIELDS) {
    const match = pattern.exec(line)
    if (match) return { key, value: (match[1] ?? '').trim() }
  }
  return undefined
}

export function stateOf(parsed: Parsed, ageMs: number): WorkerState {
  if (/^blocked\b/i.test(parsed.now)) return 'blocked'
  if (/^done\b/i.test(parsed.now)) return 'done'
  if (ageMs >= STALE_MS) return 'stale'
  return 'working'
}

export function toWorker(name: string, text: string, changedMs: number, nowMs: number): Worker {
  const parsed = parse(text, name)
  const ageMs = Math.max(0, nowMs - changedMs)
  const state = stateOf(parsed, ageMs)
  const idleMinutes = state === 'stale' ? Math.floor(ageMs / 60000) : 0
  return { name, ...parsed, state, changedMs, idleMinutes }
}

export function inOrder(workers: readonly Worker[], align: Align): Worker[] {
  const isBottom = align === 'bottom'
  const byAge = (a: Worker, b: Worker) => a.changedMs - b.changedMs || a.name.localeCompare(b.name)
  const sorted = [...workers].sort(isBottom ? byAge : (a, b) => byAge(b, a))
  const done = sorted.filter(worker => worker.state === 'done')
  const running = sorted.filter(worker => worker.state !== 'done')
  return isBottom ? [...done, ...running] : [...running, ...done]
}

export function flip(align: Align): Align {
  return align === 'bottom' ? 'top' : 'bottom'
}

export function asAlign(value: unknown): Align {
  return value === 'bottom' ? 'bottom' : 'top'
}

export function asTab(value: unknown): Tab {
  return value === 'workers' ? 'workers' : 'stages'
}

export const TERMINAL_MARK = '•'

export function terminalIcon(icon: string): string {
  const bare = icon.replace(/\uFE0F/g, '')
  // A terminal draws a text-default emoji such as U+2328 one column wide while the layout counts two.
  return /^\p{Emoji_Presentation}$/u.test(bare) ? bare : TERMINAL_MARK
}
