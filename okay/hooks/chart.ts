import type { ModelRule, RequestModel, Worker } from '../types'
import { readableModel } from './spawn'

export function rulesOf(text: string): ModelRule[] {
  try {
    const rules: unknown = JSON.parse(text)
    if (!Array.isArray(rules)) return []
    return rules.filter((rule): rule is ModelRule =>
      Array.isArray(rule) && rule.length === 3 && rule.every(part => typeof part === 'string') &&
      rule[0].trim() !== '' && rule[2].trim() !== '',
    )
  } catch {
    return []
  }
}

const EFFORT_LETTER: Record<string, string> = { low: 'L', medium: 'M', high: 'H', xhigh: 'X', max: 'F' }

export function modelOf(line: string, rules: readonly ModelRule[], request?: RequestModel) {
  const [stored = '', ...rest] = line.split(' · ')
  const current = readableModel(request?.model, undefined)
  const active = request && (stored === '' || stored === current || stored === request.model) ? request : undefined
  const id = active?.model ?? stored
  const rule = rules.find(([find]) => id.toLowerCase().includes(find.toLowerCase()))
  const name = rule?.[1] || (rule ? readableModel(id, undefined) : stored || current)
  const level = rest.join(' · ') || active?.effort
  const letter = EFFORT_LETTER[(level ?? '').toLowerCase()] ?? ''
  return { name, suffix: level ? ` · ${level}` : '', letter, color: rule?.[2] }
}

export function titleOf(title: string): string {
  return title.replace(/^(?:T\d+\.\d+|S\d+)\s+/, '')
}

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const WIDE = /[\p{Emoji_Presentation}\p{Script=Han}\p{Script=Hangul}\u3000-\u30ff\uff01-\uff60\ufe0f]/u

export function field(text: string, width: number): string {
  if (width <= 0) return ''
  let room = width
  let clip = ''
  for (const { segment, index } of graphemes.segment(text)) {
    if (room === 0) return clip
    const size = WIDE.test(segment) ? 2 : 1
    if (room < size) return text.slice(0, index) + '…'
    if (room === size) clip = text.slice(0, index) + '…'.padEnd(size)
    room -= size
  }
  return text + ' '.repeat(room)
}

export function chartOf(list: readonly Worker[], hideDone: boolean, columns: number, rules: readonly ModelRule[]) {
  const models = new Map(list.map(worker => [worker, modelOf(worker.model, rules, worker.request)] as const))
  const steps = Math.max(3, ...list.map(worker => `${worker.done}/${worker.total}`.length))
  const modelWidth = Math.min(Math.floor(columns / 4), Math.max(0, ...Array.from(models.values(), value => value.name.length)))
  const letterWidth = Array.from(models.values()).some(model => model.letter !== '') ? 2 : 0
  const now = columns >= 72 ? Math.floor(columns / 3) : 0
  const bar = Math.max(1, Math.min(6, columns - modelWidth - letterWidth - steps - 12))
  const left = columns - now - steps - bar - (modelWidth ? modelWidth + letterWidth + 1 : 0) - 3
  const levels = Math.max(1, Math.floor((left - 10) / 2))
  const rows = branchesOf(list, hideDone, levels).map(branch => {
    const { worker, rails, hasNext } = branch
    const wire = rails.map(active => active ? '│ ' : '  ').join('') + (hasNext ? '├▶' : '└▶')
    const filled = worker.total ? Math.round(bar * worker.done / worker.total) : 0
    const model = models.get(worker)!
    const modelName = field(model.name, modelWidth).trimEnd()
    return {
      ...branch, wire, model, modelName,
      effort: field(model.letter && ` ${model.letter}`, modelWidth + letterWidth - modelName.length),
      title: field(titleOf(worker.title), left - wire.length - 3),
      filled: '█'.repeat(filled), empty: '░'.repeat(bar - filled),
      steps: `${worker.done}/${worker.total}`.padEnd(steps),
      now: now && worker.now ? field(`Now: ${worker.now}`, now - 2).trimEnd() : '',
      fullTitle: titleOf(worker.title),
      fraction: worker.total ? Math.min(1, worker.done / worker.total) : 0,
      fullSteps: `${worker.done}/${worker.total}`,
      fullNow: now && worker.now ? `Now: ${worker.now}` : '',
    }
  })
  const cells = { model: modelWidth ? modelWidth + 1 : 0, letter: letterWidth, bar, steps: steps + 1, now: now ? now - 2 : 0 }
  return { rows, modelWidth, cells }
}

export type ChartRow = ReturnType<typeof chartOf>['rows'][number]
export type ChartCells = ReturnType<typeof chartOf>['cells']

export type Branch = {
  worker: Worker
  parent: Worker | undefined
  depth: number
  rails: boolean[]
  hasNext: boolean
  hasChildren: boolean
  overflow: boolean
}

export function branchesOf(list: readonly Worker[], hideDone: boolean, levels: number): Branch[] {
  const agents = new Map<string, Worker>()
  for (const worker of list) {
    if (worker.agent) agents.set(worker.agent, worker)
  }

  const parents = new Map<Worker, Worker | undefined>()
  for (const worker of list) {
    if (hideDone && worker.state === 'done') continue
    const path = new Set<Worker>()
    let node: Worker | undefined = worker
    while (node && !parents.has(node)) {
      path.add(node)
      const parent = agents.get(node.parent)
      parents.set(node, parent && !path.has(parent) ? parent : undefined)
      node = parent
    }
  }

  const children = new Map<Worker | undefined, Worker[]>()
  for (const worker of list) {
    if (!parents.has(worker)) continue
    const parent = parents.get(worker)
    const siblings = children.get(parent) ?? []
    siblings.push(worker)
    children.set(parent, siblings)
  }

  const pending: Branch[] = []
  const rows: Branch[] = []
  function pushChildren(parent: Worker | undefined, depth: number, rails: boolean[]) {
    const group = children.get(parent) ?? []
    for (let i = group.length - 1; i >= 0; i--) {
      const worker = group[i]!
      pending.push({
        worker, parent, depth, rails,
        hasNext: i < group.length - 1,
        hasChildren: children.has(worker),
        overflow: depth > levels,
      })
    }
  }

  pushChildren(undefined, 1, [])
  while (pending.length) {
    const row = pending.pop()!
    rows.push(row)
    const rails = row.overflow ? row.rails : [...row.rails, row.hasNext]
    pushChildren(row.worker, row.depth + 1, rails)
  }
  return rows
}
