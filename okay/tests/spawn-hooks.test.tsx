import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { AgentSpawnInput, On } from 'claude-code'

import { PANE, ROOT, cardsOf, diskOf, fakeEngine, openCards, slashed } from './fake'
import type { Disk } from './fake'

const NL = String.fromCharCode(10)
const TASK = 'Find why the login test fails.'
const END = { answer: '', durationMs: 1, isAborted: false, turnId: 't1' } as const
const WORKERS = {
  command: 'ok-workers',
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 120 },
} as const

type Spawned = { prompt: string; description: string }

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

function fakeSpawner(on: On, answer: { model: string; agentId: string } | { deny: string }) {
  const seen: Spawned[] = []
  on('agent.spawn', (_, e) => {
    seen.push({ prompt: e.prompt, description: e.description })
    return answer
  })
  on('turn.complete', () => ({ text: '' }))
  return seen
}

async function startAt($: Parameters<TestBody>[0], on: On, disk: Disk) {
  mock.clock(on, { now: 1000 })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
}

function texts(disk: Disk): string[] {
  return [...disk.files.values()].map(file => file.text)
}

function byTitle(disk: Disk, title: string) {
  return [...disk.files].find(([, file]) => file.text.startsWith(`# ${title}\n`))
}

test('a spawn writes the head from the call and adds the progress block to the prompt', async ($, on) => {
  const disk = diskOf({})
  const seen = fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test', subagentType: 'general-purpose', model: 'haiku' }))

  const [name, file] = [...disk.files][0] ?? []
  expect(name).toMatch(/^fix-the-login-test-[a-z0-9]+\.md$/)
  expect(file?.text).toBe('# Fix the login test\nModel: Haiku 5.5\nAgent: a1\nNow: Starting\n')
  expect(seen[0]?.prompt.startsWith(TASK)).toBe(true)
  expect(seen[0]?.prompt).toContain(`${name}`)
  expect(seen[0]?.prompt).toContain('<progress-file>')
  expect(seen[0]?.prompt).toContain('Add `Icon:')
})

test('an Icon line in the spawner prompt becomes the icon and the block does not ask for one', async ($, on) => {
  const disk = diskOf({})
  const seen = fakeSpawner(on, { model: 'claude-opus-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: `${TASK}\nIcon: 🔍\n`, description: 'Fix the login test' }))

  expect(texts(disk)).toEqual(['# Fix the login test\nIcon: 🔍\nModel: Opus 5.5\nAgent: a1\nNow: Starting\n'])
  expect(seen[0]?.prompt).not.toContain('Add `Icon:')
})

test('a spawn with no model gets the resolved model line after it starts', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-sonnet-5-1', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Check it' }))

  expect(texts(disk)).toEqual(['# Check it\nModel: Sonnet 5.1\nAgent: a1\nNow: Starting\n'])
})

test('a read-only agent type gets a card but no block in its prompt', async ($, on) => {
  const disk = diskOf({})
  const seen = fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Look around', subagentType: 'Explore' }))

  expect(disk.files.size).toBe(1)
  expect(seen[0]?.prompt).toBe(TASK)
})

test('turning the injection off writes no file and leaves the prompt alone', async ($, on) => {
  const disk = diskOf({})
  disk.env.AGENT_PROGRESS_INJECT = 'off'
  const seen = fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' }))

  expect(disk.files.size).toBe(0)
  expect(seen[0]?.prompt).toBe(TASK)
})

test('the old folder setting moves neither the spawned files nor the pane', async ($, on) => {
  const disk = diskOf({})
  disk.env.AGENT_PROGRESS_DIR = 'notes/progress'
  const seen = fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' }))
  expect(disk.files.size).toBe(1)
  expect(slashed(seen[0]?.prompt ?? '')).toContain('/repo/.ok/progress/fix-the-login-test-')
  expect(slashed(seen[0]?.prompt ?? '')).not.toContain('notes/progress')

  await $.command.run(WORKERS)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  expect(cardsOf(await ui.drawn()).map(card => card.lines[1])).toEqual(['Fix the login test'])
  await ui.unmount()
})

test('the end of an agent turn marks its card Done when the agent did not', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' }))

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  expect(texts(disk)[0]).toContain('Now: Done')
})

test('a resume of an ended agent sets its card back to work, and its next end marks it Done again', async ($, on) => {
  const disk = diskOf({})
  const seen = fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' }))
  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'Fix the login test', resume: { agentId: 'a1' } }))

  expect(disk.files.size).toBe(1)
  expect(texts(disk)[0]).toContain('Now: Resumed')
  expect(seen[1]?.prompt).toBe('One more item.')

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })

  expect(texts(disk)[0]).toContain('Now: Done')
})

test('a resume of an agent with no card writes no file', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'zz' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'Unknown', resume: { agentId: 'zz' } }))

  expect(disk.files.size).toBe(0)
})

test('an aborted or failed agent is marked blocked, and an agent that said Blocked keeps its reason', async ($, on) => {
  const disk = diskOf({})
  let count = 0
  on('agent.spawn', () => ({ model: 'claude-haiku-5-5', agentId: `a${(count += 1)}` }))
  on('turn.complete', () => ({ text: '' }))
  await startAt($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'One' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Two' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Three' }))
  const three = byTitle(disk, 'Three')
  if (three) disk.files.set(three[0], { ...three[1], text: three[1].text.replace('Now: Starting', 'Now: Blocked: no network') })

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'aborted', isAborted: true })
  await $.turn.complete({ ...END, agentId: 'a2', reason: 'error' })
  await $.turn.complete({ ...END, agentId: 'a3', reason: 'answer' })

  expect(byTitle(disk, 'One')?.[1].text).toContain('Now: Blocked: stopped')
  expect(byTitle(disk, 'Two')?.[1].text).toContain('Now: Blocked: failed')
  expect(byTitle(disk, 'Three')?.[1].text).toContain('Now: Blocked: no network')
})

test('a turn end of the main loop or of an unknown agent changes no file', async ($, on) => {
  const text = '# Plain\nNow: working\n'
  const disk = diskOf({ 'P.md': { text, mtimeMs: 1000 } })
  fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.turn.complete({ ...END, reason: 'answer' })
  await $.turn.complete({ ...END, agentId: 'zz', reason: 'answer' })

  expect(disk.files.get('P.md')?.text).toBe(text)
})

test('a refused spawn leaves its card blocked', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { deny: 'not allowed' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' })).catch(() => undefined)

  expect(texts(disk)[0]).toContain('Now: Blocked: not started')
})

test('two spawns with the same description get two files', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-haiku-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Same task' }))
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Same task' }))

  expect(disk.files.size).toBe(2)
})

test('the effort of the Agent call joins the model line', async ($, on) => {
  const disk = diskOf({})
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a1' }))
  on('turn.complete', () => ({ text: '' }))
  let callId = ''
  on('tool.call', (_, e) => {
    callId = e.tool_use_id
    return { result: {} }
  })
  await startAt($, on, disk)

  await $.tool.call({ tool: 'Agent', prompt: TASK, description: 'Plan the fix', model: 'opus', effort: 'high' })
  await $.agent.spawn(spawnOf({ tool_use_id: callId, prompt: TASK, description: 'Plan the fix', model: 'opus' }))

  expect(texts(disk)).toEqual(['# Plan the fix' + NL + 'Model: Opus 5.5 · high' + NL + 'Agent: a1' + NL + 'Now: Starting' + NL])
})

test('a fork with no model shows the parent model', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-opus-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Side task', fork: true, subagentType: 'fork' }))

  expect(texts(disk)).toEqual(['# Side task' + NL + 'Model: Opus 5.5' + NL + 'Agent: a1' + NL + 'Now: Starting' + NL])
})

test('with no spawn record, as after a reload, an end and a resume find the file by its Agent line and touch no other file', async ($, on) => {
  const own = '# Own\nModel: Opus 5.5\nAgent: a1\nNow: working\n- [ ] 1. a\n'
  const later = '# Later\nAgent: a2\nNow: Done\n'
  const prefix = '# Prefix\nAgent: a12\nNow: working\n'
  const old = '# Old format\nModel: Opus 5.5\nNow: working\n'
  const board = '# Plan\nAgent: a1\n## S1\n- [ ] x\n'
  const disk = diskOf({
    'stages.md': { text: board, mtimeMs: 1000 },
    'prefix.md': { text: prefix, mtimeMs: 1000 },
    'old.md': { text: old, mtimeMs: 1000 },
    'own.md': { text: own, mtimeMs: 1000 },
    'later.md': { text: later, mtimeMs: 1000 },
  })
  const seen = fakeSpawner(on, { model: 'claude-opus-5-5', agentId: 'a2' })
  await startAt($, on, disk)

  await $.turn.complete({ ...END, agentId: 'a1', reason: 'answer' })
  await $.agent.spawn(spawnOf({ prompt: 'One more item.', description: 'Later', resume: { agentId: 'a2' } }))

  expect(disk.files.get('own.md')?.text).toBe(own.replace('Now: working', 'Now: Done'))
  expect(disk.files.get('later.md')?.text).toBe(later.replace('Now: Done', 'Now: Resumed'))
  expect(disk.files.get('prefix.md')?.text).toBe(prefix)
  expect(disk.files.get('old.md')?.text).toBe(old)
  expect(disk.files.get('stages.md')?.text).toBe(board)
  expect(seen[0]?.prompt).toBe('One more item.')
})

test('an old file with no Agent line still makes a whole card', async ($, on) => {
  const disk = diskOf({ 'old.md': { text: '# Old format\nIcon: 🧪\nModel: Opus 5.5\nNow: working\n- [x] 1. a\n- [ ] 2. b\n', mtimeMs: 1000 } })
  fakeSpawner(on, { model: 'claude-opus-5-5', agentId: 'a1' })
  await startAt($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  expect(cardsOf(await ui.drawn())[0]?.lines).toEqual(['🧪', 'Old format', 'Opus 5.5', 'Steps 1/2', 'working'])
  await ui.unmount()
})

test('the Agent line in a new file never shows on its card', async ($, on) => {
  const disk = diskOf({})
  fakeSpawner(on, { model: 'claude-opus-5-5', agentId: 'a1' })
  await startAt($, on, disk)
  await $.agent.spawn(spawnOf({ prompt: TASK, description: 'Fix the login test' }))
  await $.command.run(WORKERS)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  const [card] = cardsOf(await ui.drawn())
  expect(card?.lines.some(line => line.includes('a1'))).toBe(false)
  expect(card?.lines).toContain('Fix the login test')
  await ui.unmount()
})
