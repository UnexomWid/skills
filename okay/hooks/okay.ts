import type { TurnCompleteReason, TurnUsage } from 'claude-code'

import type { WorkerState } from '../types'
import { parse, stateOf } from './parse'
import { joinPath, OK_FOLDER } from './spawn'

export const STATS_FILE = 'stats.jsonl'
export const NOTHING_PASSED = '(nothing)'

const MODEL_SPLIT = ' · '
const PLACEHOLDER = /\{\{(\w+)\}\}/g

export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type StatsLine = {
  title: string
  agent: string
  model: string
  effort: string
  start: string
  end: string
  wallSeconds: number
  stepsDone: number
  stepsTotal: number
  state: WorkerState
  now: string
  reason: TurnCompleteReason
  resumes: number
  modelId?: string
  tokens?: Tokens
  toolCalls?: number
}

export type Ending = {
  text: string
  agentId: string
  endMs: number
  durationMs: number
  reason: TurnCompleteReason
  resumes: number
  usage: TurnUsage | undefined
  toolCalls?: number | undefined
}

export function okPathOf(root: string, ...parts: string[]): string {
  return joinPath(root, OK_FOLDER, ...parts)
}

export function statsLineOf(ending: Ending): StatsLine {
  const parsed = parse(ending.text, '')
  const [model = '', effort = ''] = parsed.model.split(MODEL_SPLIT)
  const { usage } = ending
  return {
    title: parsed.title,
    agent: ending.agentId,
    model,
    effort,
    start: new Date(ending.endMs - ending.durationMs).toISOString(),
    end: new Date(ending.endMs).toISOString(),
    wallSeconds: Math.round(ending.durationMs / 1000),
    stepsDone: parsed.done,
    stepsTotal: parsed.total,
    state: stateOf(parsed, 0),
    now: parsed.now,
    reason: ending.reason,
    resumes: ending.resumes,
    ...(usage === undefined
      ? {}
      : {
          modelId: usage.model,
          tokens: {
            input: usage.input_tokens,
            output: usage.output_tokens,
            cacheRead: usage.cache_read_input_tokens,
            cacheWrite: usage.cache_creation_input_tokens,
          },
        }),
    ...(ending.toolCalls === undefined ? {} : { toolCalls: ending.toolCalls }),
  }
}

export function withLine(text: string, line: StatsLine): string {
  const head = text === '' || text.endsWith('\n') ? text : `${text}\n`
  return `${head}${JSON.stringify(line)}\n`
}

export function promptOf(template: string, values: Record<string, string>): string {
  return template.replace(PLACEHOLDER, (whole, key: string) => values[key] ?? whole)
}

export function argsOf(args: string): string {
  const plain = args.trim()
  return plain === '' ? NOTHING_PASSED : plain
}
