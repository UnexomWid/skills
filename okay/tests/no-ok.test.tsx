import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { AgentSpawnInput, On } from 'claude-code'

import { OK, OK_PROGRESS, PANE, ROOT, diskOf, fakeEngine, slashed, withOk, withoutOk } from './fake'
import type { Disk } from './fake'

const RUN = { origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } } as const
const END = { answer: '', durationMs: 1000, isAborted: false, turnId: 't1' } as const
const TASK = 'Build the login form.'
const NO_OK_LINE = 'No .ok folder in this project. /ok-init makes one.'
const OTHER_COMMANDS = ['ok-continue', 'ok-rules', 'ok-retro', 'ok-stop', 'ok-workers', 'ok-stages'] as const
const ALL_COMMANDS = ['ok-init', ...OTHER_COMMANDS]
const LONG_WAIT = 30_000

async function start($: Parameters<TestBody>[0], on: On, disk: Disk) {
  const clock = mock.clock(on, { now: 1000 })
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
  on('tool.call', () => ({ result: {} }))
  return prompts
}

function expectSilent(disk: Disk) {
  expect(disk.writes).toEqual([])
  expect(disk.files.size).toBe(0)
  expect(disk.elsewhere.size).toBe(0)
  expect(disk.looks).toEqual([])
  expect(disk.reads).toEqual([])
  expect(disk.titles).toEqual([])
  expect(disk.submitted).toEqual([])
}

test('with no .ok folder the session start registers the commands, opens no pane, polls nothing and writes nothing', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  const clock = await start($, on, disk)

  await clock.advance(LONG_WAIT)

  expect([...disk.commands].sort()).toEqual([...ALL_COMMANDS].sort())
  expectSilent(disk)
})

test('with no .ok folder each Okay command but /ok-init answers one line that names /ok-init and does nothing else', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  for (const name of OTHER_COMMANDS) disk.prompts.set(`${name}.md`, `Run ${name}.`)
  const clock = await start($, on, disk)
  const store = { ...disk.store }

  for (const name of OTHER_COMMANDS) {
    const answer = await $.command.run({ ...RUN, command: name, args: '' })
    expect(answer.text).toBe(NO_OK_LINE)
  }
  await clock.advance(LONG_WAIT)

  expectSilent(disk)
  expect(disk.store).toEqual(store)
})

test('with no .ok folder /ok-init still hands its prompt to Claude and writes nothing itself', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  disk.prompts.set('ok-init.md', 'Set up: {{args}}')
  const clock = await start($, on, disk)

  const answer = await $.command.run({ ...RUN, command: 'ok-init', args: 'a game' })
  await clock.settle()

  expect(answer.text).toBe('/ok-init: Okay hands the steps to Claude.')
  expect(disk.submitted).toEqual([{ text: 'Set up: a game', asUser: true }])
  expect(disk.writes).toEqual([])
  expect(disk.titles).toEqual([])
})

test('with no .ok folder a spawn, a read-only spawn and a resume leave the prompt alone and write no file', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  const prompts = spawner(on)
  await start($, on, disk)

  await $.tool.call({ tool: 'Agent', prompt: TASK, description: 'T1.1 Login form', model: 'opus', effort: 'high' })
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Look around', subagentType: 'Explore' }))
  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'T1.1 Login form', resume: { agentId: 'a1' } }))

  expect(prompts).toEqual([TASK, TASK, 'One more item.'])
  expectSilent(disk)
})

test('with no .ok folder tool calls and the end of a worker or of the main loop write nothing', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  spawner(on)
  const clock = await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Login form' }))

  await $.tool.call({ tool: 'Read', file_path: '/repo/a.txt', agentId: 'a1' })
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'aborted', isAborted: true })
  await $.turn.complete({ ...END, reason: 'answer' })
  await clock.advance(LONG_WAIT)

  expectSilent(disk)
})

test('a pane left open with no .ok folder draws only the /ok-init line and writes nothing', async ($, on) => {
  const disk = withoutOk(diskOf({}, { tab: 'stages' }))
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^No \.ok\/ folder/ }))?.text).toBe('No .ok/ folder in this project. Run /ok-init.')
  await ui.unmount()

  expect(disk.writes).toEqual([])
  expect(disk.titles).toEqual([])
})

test('when the .ok folder appears in the session, the next event starts the plugin with no restart', async ($, on) => {
  const disk = withoutOk(diskOf({}))
  const prompts = spawner(on)
  const clock = await start($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.1 Before' }))
  expect(prompts[0]).toBe(TASK)

  withOk(disk)
  await $.turn.complete({ ...END, reason: 'answer' })
  await clock.settle()

  expect(disk.titles).toEqual(['Okay'])
  expect(disk.looks).toContain(OK_PROGRESS)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'T1.2 After' }))
  await $.turn.complete({ ...END, agentId: 'a2', reason: 'answer' })

  expect([...disk.files.keys()]).toEqual([expect.stringMatching(/^t1-2-after-[a-z0-9]+\.md$/)])
  expect(slashed(prompts[1] ?? '')).toContain(`${OK_PROGRESS}/t1-2-after-`)
  expect(slashed(prompts[1] ?? '')).toContain(`${OK}/reports/T1.2_after.md`)
  expect(disk.elsewhere.get(`${OK}/stats.jsonl`)?.text).toContain('"agent":"a2"')
  expect((await $.command.run({ ...RUN, command: 'ok-workers', args: '' })).text).toBe('Okay pane opened on Workers.')

  const looks = disk.looks.length
  await clock.advance(LONG_WAIT)
  expect(disk.looks.length).toBeGreaterThan(looks)
  expect(disk.titles).toEqual(['Okay', 'Okay'])
})
