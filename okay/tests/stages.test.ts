import { expect, test } from 'claude-code/testing'

import type { Stage, Worker } from '../types'
import { toWorker } from '../hooks/parse'
import {
  isStageOpen,
  parseStages,
  stageIdOf,
  stageKeyOf,
  stageStateOf,
  workerFor,
  taskIdOf,
  workerLineOf,
} from '../hooks/stages'

const PLAN = `# Qualia plan
## S6 Stages board
The user wants it first.
- [x] T6.1 Build the board @T6.1 Stages board
- [U] T6.2 Look at the live board
## S7 User feedback
- [>] T7.1 Jump keys and window layout @T7.1 Jump keys
- [ ] T7.2 Role colors
- [!] T7.3 Jump height: waits for a value
`

const stageOf = (...marks: string[]): Stage => parseStages(`## S\n${marks.map(mark => `- [${mark}] t`).join('\n')}\n`).stages[0] as Stage

test('the sample plan gives its title, stages, notes, marks and links', () => {
  const plan = parseStages(PLAN)

  expect(plan.title).toBe('Qualia plan')
  expect(plan.stages.map(stage => stage.name)).toEqual(['S6 Stages board', 'S7 User feedback'])
  expect(plan.stages[0]?.notes).toEqual(['The user wants it first.'])
  expect(plan.stages[0]?.tasks).toEqual([
    { text: 'T6.1 Build the board', mark: 'done', link: 'T6.1 Stages board' },
    { text: 'T6.2 Look at the live board', mark: 'user', link: '' },
  ])
  expect(plan.stages[1]?.tasks.map(task => task.mark)).toEqual(['working', 'next', 'blocked'])
  expect(plan.stages[1]?.tasks[2]?.text).toBe('T7.3 Jump height: waits for a value')
})

test('Windows line ends leave no carriage return in a name, a task or a link', () => {
  const plan = parseStages(PLAN.replace(/\n/g, '\r\n'))

  expect(plan).toEqual(parseStages(PLAN))
})

test('star and plus bullets and an upper case X are tasks with the right mark', () => {
  const plan = parseStages('## S\n* [X] a\n+ [U] b\n  - [>] c\n')

  expect(plan.stages[0]?.tasks.map(task => [task.text, task.mark])).toEqual([
    ['a', 'done'],
    ['b', 'user'],
    ['c', 'working'],
  ])
})

test('an upper case U is the user turn now and a lower case u is a user task that is not due yet', () => {
  const plan = parseStages('## S\n- [U] T1.1 now\n- [u] T1.2 later\n')

  expect(plan.stages[0]?.tasks.map(task => [task.text, task.mark])).toEqual([
    ['T1.1 now', 'user'],
    ['T1.2 later', 'later'],
  ])
})

test('a user task that is not due yet does not make its stage the user turn', () => {
  expect(stageStateOf(stageOf('x', 'u'))).toBe('next')
  expect(stageStateOf(stageOf('u', 'u'))).toBe('next')
  expect(stageStateOf(stageOf('x', 'u', '>'))).toBe('working')
  expect(stageStateOf(stageOf('x', 'u', 'U'))).toBe('user')
})

test('an unknown or empty mark counts as next and does not drop the task', () => {
  const plan = parseStages('## S\n- [?] a\n- [] b\n- [-] c\n')

  expect(plan.stages[0]?.tasks.map(task => task.mark)).toEqual(['next', 'next', 'next'])
})

test('a task before the first stage goes into a stage with no name, and text before it is dropped', () => {
  const withTask = parseStages('# P\nAbout this plan.\n- [ ] early\n## S1\n- [x] late\n')
  const noTask = parseStages('# P\nThe numbers rise by 1.\n### Rule\n## S1\n- [x] late\n')

  expect(withTask.stages.map(stage => [stage.name, stage.notes, stage.tasks.length])).toEqual([['', [], 1], ['S1', [], 1]])
  expect(noTask).toEqual({ title: 'P', stages: [{ name: 'S1', notes: [], tasks: [{ text: 'late', mark: 'done', link: '' }] }] })
})

test('lines in any order: a stage line after tasks starts a new stage and a late title still counts', () => {
  const plan = parseStages('## A\n- [x] a1\nnote a\n## B\n- [ ] b1\n# Late title\n')

  expect(plan.title).toBe('Late title')
  expect(plan.stages.map(stage => [stage.name, stage.notes, stage.tasks.length])).toEqual([
    ['A', ['note a'], 1],
    ['B', [], 1],
  ])
})

test('a deeper heading and a plain bullet are notes, not stages or tasks', () => {
  const plan = parseStages('## S\n### Detail\n- just a bullet\n')

  expect(plan.stages.length).toBe(1)
  expect(plan.stages[0]?.notes).toEqual(['Detail', '- just a bullet'])
  expect(plan.stages[0]?.tasks).toEqual([])
})

test('the @ part is cut from the task text and an @ inside a word is no link', () => {
  const tasks = parseStages('## S\n- [ ] mail a@b.com\n- [ ] Fix it   @  Worker One  \n- [ ] @Only link\n').stages[0]?.tasks

  expect(tasks?.[0]).toEqual({ text: 'mail a@b.com', mark: 'next', link: '' })
  expect(tasks?.[1]).toEqual({ text: 'Fix it', mark: 'next', link: 'Worker One' })
  expect(tasks?.[2]).toEqual({ text: 'Only link', mark: 'next', link: 'Only link' })
})

test('an empty file and a file of blank lines give no stages', () => {
  expect(parseStages('')).toEqual({ title: '', stages: [] })
  expect(parseStages('\n  \r\n\n').stages).toEqual([])
})

test('the stage state: blocked wins, then the user turn, then in work, then done, else next', () => {
  expect(stageStateOf(stageOf('x', '>', 'U', '!'))).toBe('blocked')
  expect(stageStateOf(stageOf('x', '>', 'U'))).toBe('user')
  expect(stageStateOf(stageOf('x', '>', ' '))).toBe('working')
  expect(stageStateOf(stageOf('x', 'X'))).toBe('done')
  expect(stageStateOf(stageOf('x', ' '))).toBe('next')
})

test('a stage with no tasks is next, never done', () => {
  expect(stageStateOf({ name: 'S', notes: ['n'], tasks: [] })).toBe('next')
})

test('a stage id is S, a number, then a space, at the start of the stage name', () => {
  expect(stageIdOf('S11 Movers: moving platform')).toEqual({ id: 'S11', name: 'Movers: moving platform' })
  expect(stageIdOf('S1 X')).toEqual({ id: 'S1', name: 'X' })
  expect(stageIdOf('S11')).toEqual({ id: '', name: 'S11' })
  expect(stageIdOf('S1.2 Sub')).toEqual({ id: '', name: 'S1.2 Sub' })
  expect(stageIdOf('Stage 3')).toEqual({ id: '', name: 'Stage 3' })
  expect(stageIdOf('s3 lower')).toEqual({ id: '', name: 's3 lower' })
})

test('a done stage is closed and any other stage open by default, and a click choice overrides both', () => {
  const plan = parseStages('## A\n- [x] a\n## B\n- [ ] b\n- [ ] c\n')
  const [done, next] = plan.stages as [Stage, Stage]

  expect([isStageOpen(done, 0, {}), isStageOpen(next, 1, {})]).toEqual([false, true])
  expect([isStageOpen(done, 0, { A: true }), isStageOpen(next, 1, { B: false })]).toEqual([true, false])
})

test('a stage with no name gets a key of its own place so its click choice does not leak to another', () => {
  const plan = parseStages('- [ ] a\n## B\n- [ ] b\n')

  expect(plan.stages.map((stage, index) => stageKeyOf(stage, index))).toEqual(['#0', 'B'])
})

const worker = (title: string, changedMs: number, now = 'x'): Worker => toWorker(title, `# ${title}\nNow: ${now}\n`, changedMs, changedMs)

test('a link finds its worker with no regard to case and outer spaces', () => {
  const list = [worker('Other', 1), worker('T7.1 Jump keys', 2)]

  expect(workerFor('  t7.1 JUMP keys ', list)?.title).toBe('T7.1 Jump keys')
})

test('no link, a blank link or a title with no card finds no worker', () => {
  const list = [worker('T7.1 Jump keys', 2), worker('', 3)]

  expect(workerFor('', list)).toBeUndefined()
  expect(workerFor('   ', list)).toBeUndefined()
  expect(workerFor('T7.2 Role colors', list)).toBeUndefined()
})

test('two cards with the same title link to the newest one', () => {
  const list = [worker('Same', 5, 'new'), worker('Same', 1, 'old'), worker('Same', 3, 'mid')]

  expect(workerFor('same', list)?.now).toBe('new')
})

test('the worker line has the icon, the steps and the Now text, and says stale with its minutes', () => {
  const steps = toWorker('w', '# W\nIcon: 🧪\nNow: run it\n- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c\n', 0, 0)
  const bare = toWorker('w', '# W\n', 0, 0)
  const stale = toWorker('w', '# W\nNow: wait\n', 0, 20 * 60 * 1000)

  expect(workerLineOf(steps, '⚙️')).toBe('🧪 1/3 · run it')
  expect(workerLineOf(bare, '⚙️')).toBe('⚙️ · working')
  expect(workerLineOf(stale, '⚙️')).toBe('⚙️ · stale 20m · wait')
})

test('a task id is T, a number, a dot and a number, then a space, at the start of the text', () => {
  expect(taskIdOf('T6.6 Look at version 0.4.1')).toEqual({ id: 'T6.6', name: 'Look at version 0.4.1' })
  expect(taskIdOf('T12.10 Two digits')).toEqual({ id: 'T12.10', name: 'Two digits' })
  expect(taskIdOf('T6 Look')).toEqual({ id: '', name: 'T6 Look' })
  expect(taskIdOf('T6.6')).toEqual({ id: '', name: 'T6.6' })
  expect(taskIdOf('T6.6x Look')).toEqual({ id: '', name: 'T6.6x Look' })
  expect(taskIdOf('Do T6.6 later')).toEqual({ id: '', name: 'Do T6.6 later' })
  expect(taskIdOf('t6.6 lower case')).toEqual({ id: '', name: 't6.6 lower case' })
})
