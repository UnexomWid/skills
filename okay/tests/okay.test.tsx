import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { AgentSpawnInput, On } from 'claude-code'

import type { StatsLine } from '../hooks/okay'
import { OK, OK_PROGRESS, PANE, ROOT, cardsOf, diskOf, fakeEngine, openCards, slashed, stagesOf, withOk, withoutOk } from './fake'
import type { Disk } from './fake'

const RUN = { origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const
const END = { answer: '', durationMs: 90_000, isAborted: false, turnId: 't1' } as const
const START_MS = Date.UTC(2026, 11, 1, 10, 0, 0)
const TASK = 'Build the login form.'
const PLAN = (name: string) => `# Plan\n## S1 ${name}\n- [ ] T1.1 one\n`
const USAGE = { input_tokens: 10, output_tokens: 200, cache_read_input_tokens: 3000, cache_creation_input_tokens: 400, model: 'claude-opus-5-5' }

const PROMPT_COMMANDS = ['ok-init', 'ok-continue', 'ok-rules', 'ok-stop'] as const

async function start($: Parameters<TestBody>[0], on: On, disk: Disk, now = START_MS) {
  const clock = mock.clock(on, { now })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

function spawnOf(given: Partial<AgentSpawnInput> & Pick<AgentSpawnInput, 'prompt' | 'description'>): AgentSpawnInput {
  return {
    tool_use_id: '',
    subagentType: 'general-purpose',
    provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-opus-5-5',
    background: false,
    fork: false,
    ...given,
  }
}

function spawner(on: On) {
  const prompts: string[] = []
  let count = 0
  on('agent.spawn', (_, e) => {
    prompts.push(e.prompt)
    return { model: 'claude-opus-5-5', agentId: e.resume?.agentId ?? `a${(count += 1)}` }
  })
  on('turn.complete', () => ({ text: '' }))
  return prompts
}

function statsOf(disk: Disk): StatsLine[] {
  const text = disk.elsewhere.get(`${OK}/stats.jsonl`)?.text
  if (text === undefined) return []
  expect(text.endsWith('\n')).toBe(true)
  return text.trimEnd().split('\n').map(line => JSON.parse(line) as StatsLine)
}

function byTitle(disk: Disk, title: string) {
  return [...disk.files].find(([, file]) => file.text.startsWith(`# ${title}\n`))
}

test('each prompt command reads its own prompt file from the plugin, fills the args and the plugin path, and hands it to Claude as the user once the command is done', async ($, on) => {
  const disk = diskOf({})
  for (const name of PROMPT_COMMANDS) disk.prompts.set(`${name}.md`, `Run ${name} for: {{args}}. Files in {{plugin}}/templates. Keep {{unknown}}.`)
  const clock = await start($, on, disk)

  for (const name of PROMPT_COMMANDS) {
    disk.submitted.length = 0
    disk.reads.length = 0
    const answer = await $.command.run({ ...RUN, command: name, args: '  docs/idea.md and a game  ' })

    expect(answer.text).toBe(`/${name}: Okay hands the steps to Claude.`)
    expect(disk.submitted).toEqual([])
    await clock.settle()

    const read = disk.reads.find(path => path.endsWith(`/prompts/${name}.md`)) ?? ''
    const root = read.slice(0, -`/prompts/${name}.md`.length)
    expect(root).not.toBe('')
    expect(disk.submitted).toEqual([{ text: `Run ${name} for: docs/idea.md and a game. Files in ${root}/templates. Keep {{unknown}}.`, asUser: true }])
    expect(disk.submitted[0]?.text).not.toContain('\\')
  }
})

test('a prompt command with no args says the user passed nothing', async ($, on) => {
  const disk = diskOf({})
  disk.prompts.set('ok-init.md', 'Passed: {{args}}')
  const clock = await start($, on, disk)

  await $.command.run({ ...RUN, command: 'ok-init', args: '   ' })
  await clock.settle()

  expect(disk.submitted.map(one => one.text)).toEqual(['Passed: (nothing)'])
})

test('ok-stop starts by the context of the last response of the main session, never by the sum of a turn, and 1 time only', async ($, on) => {
  const disk = withOk(diskOf({}))
  disk.prompts.set('ok-stop.md', 'Stop: {{args}}')
  spawner(on)
  const clock = await start($, on, disk)
  const fiveSteps = { ...USAGE, input_tokens: 10, cache_read_input_tokens: 199_990, cache_creation_input_tokens: 0 }

  disk.contextTokens = 40_000
  await $.turn.complete({ ...END, reason: 'answer', usage: fiveSteps })
  await clock.settle()
  expect(disk.submitted).toEqual([])

  disk.contextTokens = 150_000
  await $.turn.complete({ ...END, agentId: 'a9', reason: 'answer', usage: USAGE })
  await clock.settle()
  expect(disk.submitted).toEqual([])

  await $.turn.complete({ ...END, reason: 'answer', usage: USAGE })
  await $.turn.complete({ ...END, reason: 'answer', usage: USAGE })
  await clock.settle()
  expect(disk.submitted).toEqual([{ text: 'Stop: The context of this session reached 150,000 tokens.', asUser: true }])
})

test('a prompt command whose prompt file is missing says so and hands nothing to Claude', async ($, on) => {
  const disk = diskOf({})
  const clock = await start($, on, disk)

  const answer = await $.command.run({ ...RUN, command: 'ok-continue', args: '' })
  await clock.settle()

  expect(slashed(answer.text ?? '')).toMatch(/^\/ok-continue: Okay cannot read its prompt file .*\/prompts\/ok-continue\.md$/)
  expect(disk.submitted).toEqual([])
})

const stageTitles = async (ui: { drawn: () => Promise<unknown> }) => stagesOf((await ui.drawn()) as never).map(stage => stage.title)

test('the stages file is .ok/stages.md, and no other stages file in the project or the scratchpad is read', async ($, on) => {
  const disk = diskOf({}, { tab: 'stages' })
  disk.files.set('stages.md', { text: PLAN('From ok'), mtimeMs: 1 })
  disk.elsewhere.set('/scratch/progress/stages.md', { text: PLAN('Scratch'), mtimeMs: 1 })
  disk.elsewhere.set(`${ROOT}/Agents/stages.md`, { text: PLAN('From agents'), mtimeMs: 1 })
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await stageTitles(ui)).toEqual(['S1 From ok 0/1'])
  await ui.unmount()
})

test('a project with .ok and no stages file yet shows one dim line that names .ok/stages.md', async ($, on) => {
  await start($, on, diskOf({}, { tab: 'stages' }))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const line = await ui.find({ type: 'Text', text: /^No stages file/ })
  expect([line?.text, line?.props.dimColor]).toEqual(['No stages file at .ok/stages.md', true])
  await ui.unmount()
})

test('a project with no .ok folder shows one dim line that points to /ok-init, even with a stages file in the scratchpad', async ($, on) => {
  const disk = withoutOk(diskOf({}, { tab: 'stages' }))
  disk.elsewhere.set('/scratch/progress/stages.md', { text: PLAN('Scratch'), mtimeMs: 1 })
  disk.files.set('stages.md', { text: PLAN('From ok'), mtimeMs: 1 })
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const line = await ui.find({ type: 'Text', text: /^No \.ok\/ folder/ })
  expect([line?.text, line?.props.dimColor]).toEqual(['No .ok/ folder in this project. Run /ok-init.', true])
  expect(stagesOf(await ui.drawn())).toEqual([])
  await ui.unmount()
})

test('a stages file with no stages keeps the line for an empty plan', async ($, on) => {
  const disk = diskOf({}, { tab: 'stages' })
  disk.files.set('stages.md', { text: '# Plan\n', mtimeMs: 1 })
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^No stages in/ }))?.text).toBe(`No stages in ${OK}/stages.md`)
  await ui.unmount()
})

test('an argument after the stages command changes nothing, writes no value, and the answer names the fixed file', async ($, on) => {
  const disk = diskOf({}, { tab: 'workers' })
  disk.files.set('stages.md', { text: PLAN('From ok'), mtimeMs: 1 })
  disk.elsewhere.set(`${ROOT}/Agents/stages.md`, { text: PLAN('From agents'), mtimeMs: 1 })
  await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })

  const answer = await $.command.run({ ...RUN, command: 'ok-stages', args: 'Agents/stages.md' })

  expect(answer.text).toBe('The stages file is always .ok/stages.md. Okay pane opened on Stages.')
  expect(disk.store.tab).toBe('stages')
  expect(Object.keys(disk.store)).not.toContain('stagesFiles')
  expect(await stageTitles(ui)).toEqual(['S1 From ok 0/1'])
  await ui.unmount()
})

test('a stages path stored by an older version is not read', async ($, on) => {
  const disk = diskOf({}, { tab: 'stages', stagesFiles: { '/repo': 'Agents/stages.md' } })
  disk.files.set('stages.md', { text: PLAN('From ok'), mtimeMs: 1 })
  disk.elsewhere.set(`${ROOT}/Agents/stages.md`, { text: PLAN('From agents'), mtimeMs: 1 })
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(await stageTitles(ui)).toEqual(['S1 From ok 0/1'])
  await ui.unmount()
})

test('in a project with .ok a spawn writes its progress file to .ok/progress and the block names it there', async ($, on) => {
  const disk = withOk(diskOf({}))
  const prompts = spawner(on)
  await start($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))

  expect([...disk.files.keys()]).toEqual([expect.stringMatching(/^t1-1-login-form-[a-z0-9]+\.md$/)])
  expect(slashed(prompts[0] ?? '')).toContain(`${OK_PROGRESS}/t1-1-login-form-`)
  await $.command.run({ ...RUN, command: 'ok-workers', args: '' })
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  expect(cardsOf(await ui.drawn()).map(card => card.lines[1])).toEqual(['T1.1 Login form'])
  await ui.unmount()
})

test('the old progress folder setting changes nothing', async ($, on) => {
  const disk = withOk(diskOf({}))
  disk.env.AGENT_PROGRESS_DIR = 'notes/progress'
  const prompts = spawner(on)
  await start($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))

  expect(disk.files.size).toBe(1)
  expect(slashed(prompts[0] ?? '')).toContain(`${OK_PROGRESS}/t1-1-login-form-`)
  expect(slashed(prompts[0] ?? '')).not.toContain('notes/progress')
})

test('progress files last written before this session started are not shown, and files of this session are', async ($, on) => {
  const disk = withOk(
    diskOf(
      {
        'old.md': { text: '# Old worker\nNow: working\n', mtimeMs: START_MS - 1 },
        'new.md': { text: '# New worker\nNow: working\n', mtimeMs: START_MS },
      },
      { tab: 'workers' },
    ),
  )
  disk.startedAt = START_MS
  await start($, on, disk, START_MS + 1000)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  expect(cardsOf(await ui.drawn()).map(card => card.lines[1])).toEqual(['New worker'])
  await ui.unmount()
})

test('each finished worker appends one valid JSON stats line with its title, model, effort, times, steps, end state and tokens', async ($, on) => {
  const disk = withOk(diskOf({}))
  spawner(on)
  let callId = ''
  on('tool.call', (_, e) => {
    callId = e.tool_use_id
    return { result: {} }
  })
  const clock = await start($, on, disk)
  await $.tool.call({ tool: 'Agent', prompt: TASK, description: 'T1.1 Login form', model: 'opus', effort: 'high' })
  await $.agent.spawn(spawnOf({ tool_use_id: callId, prompt: TASK, description: 'T1.1 Login form', model: 'opus' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.2 Stuck one' }))
  const one = byTitle(disk, 'T1.1 Login form')
  if (one) disk.files.set(one[0], { ...one[1], text: `${one[1].text}- [x] 1. a\n- [x] 2. b\n- [ ] 3. c\n` })
  await clock.advance(90_000)

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer', usage: USAGE })
  await $.turn.complete({ ...END, agentId: 'a2', reason: 'error', durationMs: 4_000 })

  const lines = statsOf(disk)
  expect(lines).toEqual([
    {
      title: 'T1.1 Login form',
      agent: 'a1',
      model: 'Opus 5.5',
      effort: 'high',
      start: '2026-12-01T10:00:00.000Z',
      end: '2026-12-01T10:01:30.000Z',
      wallSeconds: 90,
      stepsDone: 2,
      stepsTotal: 3,
      state: 'done',
      now: 'Done',
      reason: 'answer',
      resumes: 0,
      modelId: 'claude-opus-5-5',
      tokens: { input: 10, output: 200, cacheRead: 3000, cacheWrite: 400 },
    },
    {
      title: 'T1.2 Stuck one',
      agent: 'a2',
      model: 'Opus 5.5',
      effort: '',
      start: '2026-12-01T10:01:26.000Z',
      end: '2026-12-01T10:01:30.000Z',
      wallSeconds: 4,
      stepsDone: 0,
      stepsTotal: 0,
      state: 'blocked',
      now: 'Blocked: failed',
      reason: 'error',
      resumes: 0,
    },
  ])
})

test('a resumed worker adds one more line when it ends again, with its resume count', async ($, on) => {
  const disk = withOk(diskOf({}))
  spawner(on)
  await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'T1.1 Login form', resume: { agentId: 'a1' } }))
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })
  await $.agent.spawn(spawnOf({ prompt: 'And one more.', description: 'T1.1 Login form', resume: { agentId: 'a1' } }))
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'aborted', isAborted: true })

  expect(statsOf(disk).map(line => [line.agent, line.resumes, line.now])).toEqual([
    ['a1', 0, 'Done'],
    ['a1', 1, 'Done'],
    ['a1', 2, 'Blocked: stopped'],
  ])
})

test('a stats file that is there already keeps its lines, and a last line with no line end gets one', async ($, on) => {
  const disk = withOk(diskOf({}))
  disk.elsewhere.set(`${OK}/stats.jsonl`, { text: '{"title":"Earlier","agent":"z1"}', mtimeMs: 1 })
  spawner(on)
  await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  expect(statsOf(disk).map(line => line.agent)).toEqual(['z1', 'a1'])
})

test('the end of the main loop and of an agent with no progress file write no stats line', async ($, on) => {
  const disk = withOk(diskOf({}))
  spawner(on)
  await start($, on, disk)

  await $.turn.complete({ ...END, reason: 'answer' })
  await $.turn.complete({ ...END, agentId: 'zz', reason: 'answer' })

  expect(statsOf(disk)).toEqual([])
})

test('each finished worker run counts its own tool calls in the stats line, and a resumed run counts from zero', async ($, on) => {
  const disk = withOk(diskOf({}))
  spawner(on)
  on('tool.call', () => ({ result: {} }))
  await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.2 Other' }))

  await $.tool.call({ tool: 'Read', file_path: '/repo/a.txt', agentId: 'a1' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/b.txt', agentId: 'a1' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/c.txt', agentId: 'a2' })
  await $.tool.call({ tool: 'Read', file_path: '/repo/d.txt' })
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer', usage: USAGE })
  await $.turn.complete({ ...END, agentId: 'a2', reason: 'answer' })
  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'T1.1 Login form', resume: { agentId: 'a1' } }))
  await $.tool.call({ tool: 'Read', file_path: '/repo/e.txt', agentId: 'a1' })
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  expect(statsOf(disk).map(line => [line.agent, line.toolCalls, line.tokens?.output])).toEqual([
    ['a1', 2, 200],
    ['a2', 1, undefined],
    ['a1', 1, undefined],
  ])
})

test('a worker run with no tool call writes no toolCalls field', async ($, on) => {
  const disk = withOk(diskOf({}))
  spawner(on)
  await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  expect(Object.keys(statsOf(disk)[0] ?? {})).not.toContain('toolCalls')
})

test('in a project with .ok each writing worker gets the path of its report file under .ok/reports, named by task id and title', async ($, on) => {
  const disk = withOk(diskOf({}))
  disk.elsewhere.set(`${OK}/reports/T1.2_review.md`, { text: 'old', mtimeMs: 1 })
  const prompts = spawner(on)
  await start($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form: first cut' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.2 Review' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Look around', subagentType: 'Explore' }))

  expect(slashed(prompts[0] ?? '')).toContain(`Write your full report to ${OK}/reports/T1.1_login_form_first_cut.md.`)
  expect(prompts[0]).toContain('at most 8 lines')
  expect(slashed(prompts[1] ?? '')).toContain(`${OK}/reports/T1.2_review_2.md`)
  expect(prompts[2]).not.toContain('<report-file>')
})
