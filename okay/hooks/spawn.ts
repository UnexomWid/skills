import { taskIdOf } from './stages'

export const READ_ONLY_TYPES = ['Explore', 'Plan', 'claude-code-guide']
export const OK_FOLDER = '.ok'
export const REPORTS_FOLDER = 'reports'

const ICON_LINE = /^\s*icon\s*:\s*(\S.*?)\s*$/im
const NOW_LINE = /^\s*now\s*:.*$/im
const AGENT_LINE = /^\s*agent\s*:\s*(\S*)\s*$/im

export type Head = { title: string; icon: string; model: string; parent?: string }

export function folderOf(root: string): string {
  return joinPath(root, OK_FOLDER, 'progress')
}

export function joinPath(base: string, ...parts: string[]): string {
  const separator = base.includes('\\') ? '\\' : '/'
  return [base, ...parts]
    .map(part => part.replace(/[\\/]+/g, separator))
    .map((part, index) => (index === 0 ? part.replace(/[\\/]+$/, '') : part.replace(/^[\\/]+|[\\/]+$/g, '')))
    .filter((part, index) => index === 0 || part !== '')
    .join(separator)
}

export function isInjectOn(setting: string | undefined): boolean {
  return !/^(0|off|false|no)$/i.test(setting?.trim() ?? '')
}

export function fileNameOf(description: string, id: string): string {
  const slug = description
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/, '')
  const tail = id.replace(/[^A-Za-z0-9]/g, '').slice(-6).toLowerCase()
  return `${slug === '' ? 'agent' : slug}-${tail === '' ? '0' : tail}.md`
}

export function reportNameOf(description: string, tries = 0): string {
  const { id, name } = taskIdOf(oneLine(description))
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 30)
    .replace(/_+$/, '')
  const base = [id, words].filter(part => part !== '').join('_')
  const tail = tries === 0 ? '' : `_${tries + 1}`
  return `${base === '' ? 'report' : base}${tail}.md`
}

export function iconFromPrompt(prompt: string): string {
  return ICON_LINE.exec(prompt)?.[1] ?? ''
}

export function parentFromPrompt(prompt: string): string {
  return /^[ \t]*parent[ \t]*:[ \t]*(\S+)[ \t]*\r?$/im.exec(prompt)?.[1] ?? ''
}

export function readableModel(model: string | undefined, effort: string | undefined): string {
  const name = nameOf(model ?? '')
  if (name === '') return ''
  return effort ? `${name} · ${effort}` : name
}

export function headOf(head: Head): string {
  const lines = [`# ${oneLine(head.title)}`]
  if (head.icon !== '') lines.push(`Icon: ${head.icon}`)
  if (head.model !== '') lines.push(`Model: ${head.model}`)
  if (head.parent) lines.push(`Parent: ${head.parent}`)
  lines.push('Now: Starting')
  return `${lines.join('\n')}\n`
}

export function blockOf(path: string, needsIcon: boolean, report?: string): string {
  return [
    '',
    ...(report === undefined
      ? []
      : [
          '<report-file>',
          `Write your full report to ${report}. Your final message is at most 8 lines: the result, the verdict or the blocker, what the orchestrator must decide or do next, and that path.`,
          '</report-file>',
        ]),
    '<progress-file>',
    `The user watches your progress in ${path}. Its head is written. Read it, then keep it true with small edits:`,
    ...(needsIcon ? ['- Add `Icon: <one emoji for your task>` under the title.'] : []),
    '- Add 5 to 12 steps from your task as `- [ ] 1. <step>`. Change the list when the plan changes.',
    '- Each time a step ends, tick it `[x]` and set `Now:` for the next step, before you start that step.',
    '- `Now: <what you do>`: at most 5 words, 32 characters.',
    '- `Slow: <why>` (at most 6 words, 40 characters) only while something unexpected slows you. Remove it after.',
    '- At the end: `Now: Done` or `Now: Blocked: <reason>`.',
    '- More work after the end: add its steps and set `Now:` again.',
    '- Do not change the title or the Model line.',
    '</progress-file>',
  ].join('\n')
}

export function withNow(text: string, now: string): string {
  if (NOW_LINE.test(text)) return text.replace(NOW_LINE, `Now: ${now}`)
  const lines = text.split('\n')
  const at = lines.findIndex(line => line.startsWith('# '))
  lines.splice(at + 1, 0, `Now: ${now}`)
  return lines.join('\n')
}

export function withModel(text: string, model: string): string {
  const line = /^\s*model\s*:.*$/im
  if (line.test(text)) return text.replace(line, `Model: ${model}`)
  const lines = text.split('\n')
  const icon = lines.findIndex(one => /^\s*icon\s*:/i.test(one))
  const title = lines.findIndex(one => one.startsWith('# '))
  lines.splice(Math.max(icon, title) + 1, 0, `Model: ${model}`)
  return lines.join('\n')
}

export function withAgent(text: string, agentId: string): string {
  if (AGENT_LINE.test(text)) return text.replace(AGENT_LINE, `Agent: ${agentId}`)
  const lines = text.split('\n')
  const at = Math.max(...['# ', 'icon', 'model'].map(head => lines.findIndex(line => line.toLowerCase().startsWith(head))))
  lines.splice(at + 1, 0, `Agent: ${agentId}`)
  return lines.join('\n')
}

export function agentOf(text: string): string {
  return AGENT_LINE.exec(text)?.[1] ?? ''
}

export function endNow(text: string, reason: string): string | undefined {
  const now = NOW_LINE.exec(text)?.[0].replace(/^\s*now\s*:\s*/i, '') ?? ''
  if (/^(done|blocked)\b/i.test(now)) return undefined
  if (reason === 'answer') return 'Done'
  if (reason === 'aborted') return 'Blocked: stopped'
  return 'Blocked: failed'
}

function nameOf(model: string): string {
  const bare = model.replace(/\[.*\]$/, '').trim()
  const full = /^(?:claude-)?(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/i.exec(bare)
  if (full) return `${capital(full[1] ?? '')} ${full[2]}${full[3] ? `.${full[3]}` : ''}`
  if (/^(opus|sonnet|haiku|fable)$/i.test(bare)) return capital(bare)
  return bare
}

function capital(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}
