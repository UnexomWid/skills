import type { Mark, Plan, Stage, Task, Worker } from '../types'

export const STAGES_FILE = 'stages.md'

const HEADING = /^\s*(#+)\s+(.*?)\s*$/
const TASK = /^\s*[-*+]\s+\[(.?)\]\s?(.*)$/
const LINK = /(?:^|\s)@([^@]*)$/
const TASK_ID = /^(T\d+\.\d+) (.+)$/
const STAGE_ID = /^(S\d+) (.+)$/
const MARKS: Record<string, Mark> = { x: 'done', X: 'done', '>': 'working', '!': 'blocked', U: 'user', u: 'later' }

export function parseStages(text: string): Plan {
  const plan: Plan = { title: '', notes: [], stages: [] }
  let stage: Stage | undefined

  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '') continue

    const heading = HEADING.exec(line)
    if (heading && heading[1] === '#') {
      if (plan.title === '') plan.title = heading[2] ?? ''
      continue
    }
    if (heading && heading[1] === '##') {
      stage = { name: heading[2] ?? '', notes: [], tasks: [] }
      plan.stages.push(stage)
      continue
    }

    const task = TASK.exec(line)
    if (task) {
      if (!stage) {
        stage = { name: '', notes: [], tasks: [] }
        plan.stages.push(stage)
      }
      stage.tasks.push(taskOf(task[1] ?? '', task[2] ?? ''))
      continue
    }

    const note = heading ? (heading[2] ?? '') : line.trim()
    if (stage) stage.notes.push(note)
    else plan.notes.push(note)
  }

  return plan
}

function taskOf(box: string, rest: string): Task {
  const mark = MARKS[box] ?? 'next'
  const link = LINK.exec(rest)
  if (!link) return { text: rest.trim(), mark, link: '' }
  const title = (link[1] ?? '').trim()
  const text = rest.slice(0, link.index).trim()
  return { text: text === '' ? title : text, mark, link: title }
}

export function stageStateOf(stage: Stage): Mark {
  const marks = stage.tasks.map(task => task.mark)
  if (marks.includes('blocked')) return 'blocked'
  if (marks.includes('user')) return 'user'
  if (marks.includes('working')) return 'working'
  if (marks.length > 0 && marks.every(mark => mark === 'done')) return 'done'
  return 'next'
}

export function stageKeyOf(stage: Stage, index: number): string {
  return stage.name === '' ? `#${index}` : stage.name
}

export function isStageOpen(stage: Stage, index: number, folds: Record<string, boolean>): boolean {
  return folds[stageKeyOf(stage, index)] ?? stageStateOf(stage) !== 'done'
}

export function workerFor(link: string, workers: readonly Worker[]): Worker | undefined {
  const wanted = titleKey(link)
  if (wanted === '') return undefined
  return workers
    .filter(worker => titleKey(worker.title) === wanted)
    .reduce<Worker | undefined>((newest, worker) => (newest && newest.changedMs >= worker.changedMs ? newest : worker), undefined)
}

function titleKey(title: string): string {
  return title.trim().toLowerCase()
}

export function workerLineOf(worker: Worker, defaultIcon: string): string {
  const icon = worker.icon === '' ? defaultIcon : worker.icon
  const steps = worker.total > 0 ? ` ${worker.done}/${worker.total}` : ''
  const now = worker.now === '' ? worker.state : worker.now
  const said = worker.state === 'stale' ? `stale ${worker.idleMinutes}m · ${now}` : now
  return `${icon}${steps} · ${said}`
}

export function taskIdOf(text: string): { id: string; name: string } {
  const found = TASK_ID.exec(text)
  return found ? { id: found[1] ?? '', name: found[2] ?? '' } : { id: '', name: text }
}

export function stageIdOf(text: string): { id: string; name: string } {
  const found = STAGE_ID.exec(text)
  return found ? { id: found[1] ?? '', name: found[2] ?? '' } : { id: '', name: text }
}

