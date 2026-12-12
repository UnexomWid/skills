import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'

import { MINUTE, PANE, ROOT, SURFACES, asNode, cardsOf, diskOf, fakeEngine, openCards, outlineOf, rowsOf, stagesOf, textOf, workerNames } from './fake'
import type { Disk, File, Node, StageView } from './fake'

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

const JUMP_WORKER = `# T7.1 Jump keys
Icon: 🎯
Now: bind the keys
Slow: input lag in the editor
- [x] 1. Read
- [ ] 2. Bind
`

const DONE_WORKER = `# T6.1 Stages board
Icon: 🧱
Model: Opus 5.5 · high
Now: Done
- [x] 1. Build
`

const PLAIN_WORKER = `# Plain worker
Now: write the parser
- [x] 1. Read
- [ ] 2. Parse
`

const FOLDS = `## S5 Old work
- [x] a
- [x] b
## S6 Now
- [>] c
`

const GRAPHICAL = ['desktop', 'vscode', 'mobile'] as const
const USER_PURPLE = '#a371f7'

async function start($: Parameters<TestBody>[0], on: On, disk: Disk, nowMs = 2000) {
  const clock = mock.clock(on, { now: nowMs })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

const files = (all: Record<string, string>): Record<string, File> =>
  Object.fromEntries(Object.entries(all).map(([name, text]) => [name, { text, mtimeMs: 1000 }]))

const onStages = (all: Record<string, string>) => diskOf(files(all), { tab: 'stages' })

function nodesOf(tree: RenderElement | Node | undefined): Node[] {
  const node = asNode(tree)
  if (!node) return []
  return [node, ...(node.children ?? []).flatMap(child => nodesOf(asNode(child)))]
}

function outerTexts(tree: RenderElement | Node | undefined): Node[] {
  const node = asNode(tree)
  if (!node) return []
  if (node.type === 'Text') return [node]
  return (node.children ?? []).flatMap(child => outerTexts(asNode(child)))
}

const sizeOf = (value: unknown) => (typeof value === 'number' ? value : 0)

function terminalRows(value: unknown): number {
  const node = asNode(value)
  if (!node) return 0
  if (node.type === 'Text' || node.type === 'Button') return 1
  const props = node.props ?? {}
  const rows = (node.children ?? []).map(terminalRows)
  const isColumn = props.flexDirection === 'column'
  const inside = isColumn ? rows.reduce((sum, one) => sum + one, 0) + sizeOf(props.gap ?? props.rowGap) * Math.max(0, rows.length - 1) : Math.max(0, ...rows)
  const padding = sizeOf(props.paddingTop ?? props.paddingY ?? props.padding) + sizeOf(props.paddingBottom ?? props.paddingY ?? props.padding)
  const border = props.borderStyle === undefined ? 0 : 2
  return Math.max(inside, sizeOf(props.height)) + padding + border
}

test('a missing stages file shows one dim line with the fixed place on the Stages tab and nothing on the Workers tab', async ($, on) => {
  const disk = diskOf(files({ 'P.md': PLAIN_WORKER }))
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ type: 'Text', text: /stages file/i })).toBeUndefined()
    expect(workerNames(await ui.drawn())).toEqual(['P'])

    await ui.press({ key: 'tab:stages' })
    const line = await ui.find({ type: 'Text', text: /^No stages file/ })
    expect(line?.text).toBe('No stages file at .ok/stages.md')
    expect(line?.props.dimColor).toBe(true)
    expect(cardsOf(await ui.drawn())).toEqual([])
    await ui.press({ key: 'tab:workers' })
    await ui.unmount()
  }
})

test('the timeline draws nothing above the stages, one node per stage, and each open stage with its notes and task marks in one bordered box, on every surface', async ($, on) => {
  await start($, on, onStages({ 'stages.md': PLAN }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())

    const board = asNode(asNode(await ui.drawn())?.children?.[1])
    expect((board?.children ?? []).map(child => stagesOf(child as never).length)).toEqual([1, 1])
    expect(await ui.find({ type: 'Text', text: /^From |Qualia plan|stages ·|tasks/ })).toBeUndefined()
    expect(outlineOf(stages)).toEqual([
      '◆ S6 Stages board 1/2 | your turn ▾',
      '  The user wants it first.',
      '  ✓ T6.1 Build the board',
      '  ◆ T6.2 Look at the live board',
      '✗ S7 User feedback 0/3 | blocked ▾',
      '  ◉ T7.1 Jump keys and window layout',
      '  ○ T7.2 Role colors',
      '  ✗ T7.3 Jump height: waits for a value',
    ])
    expect(stages.map(stage => stage.nodeColor)).toEqual([USER_PURPLE, 'error'])
    expect(stages.flatMap(stage => stage.tasks.map(task => task.markColor))).toEqual(['ide', USER_PURPLE, 'success', 'inactive', 'error'])
    for (const stage of stages) {
      expect(stage.box?.props?.borderStyle).toBe('single')
      expect(stage.box?.props?.borderColor).toBe('subtle')
    }
    await ui.unmount()
  }
})

test('text between the plan title and the first stage is never drawn, on every surface', async ($, on) => {
  const note = 'The stages stand in the order of work. The numbers rise by 1 from top to bottom, with no gap.'
  await start($, on, onStages({ 'stages.md': PLAN.replace('# Qualia plan\n', `# Qualia plan\n${note}\n### For agents\n`) }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })

    expect(await ui.find({ type: 'Text', text: /order of work|For agents/ })).toBeUndefined()
    expect(outlineOf(stagesOf(await ui.drawn()))[0]).toBe('◆ S6 Stages board 1/2 | your turn ▾')
    expect(outlineOf(stagesOf(await ui.drawn()))[1]).toBe('  The user wants it first.')
    await ui.unmount()
  }
})

test('on desktop, VS Code and mobile one thin line grows down the rail from each node to the next and stops at the last node', async ($, on) => {
  await start($, on, onStages({ 'stages.md': `${FOLDS}## S7 Later\n- [ ] d\n` }))

  for (const surface of GRAPHICAL) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())
    const lines = stages.map(stage => asNode(stage.rail.children?.[1]))

    expect(stages.length).toBe(3)
    for (const line of lines.slice(0, -1)) {
      expect(line?.type).toBe('Box')
      expect(line?.props?.flexGrow).toBe(1)
      expect(line?.props?.backgroundColor).toBe('subtle')
      expect(Number(line?.props?.width)).toBeLessThan(1)
    }
    expect(lines[2]).toBeUndefined()
    expect(stages.map(stage => stage.rail.props?.alignItems)).toEqual(['center', 'center', 'center'])
    expect(stages.map(stage => stage.row.props?.alignItems)).toEqual(['stretch', 'stretch', 'stretch'])
    await ui.unmount()
  }
})

test('on the terminal the rail of each stage has one line cell of its own for every row of its box, cards and their bars included, with no wrap setting that could cut it', async ($, on) => {
  const disk = onStages({ 'stages.md': `${PLAN}## S8 Last\n- [ ] T8.1 Sound pass\n`, 'jump.md': JUMP_WORKER, 'board.md': DONE_WORKER })
  await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const stages = stagesOf(await ui.drawn())
  const cellsOf = (stage: StageView) => (stage.rail.children ?? []).map(asNode).filter((cell): cell is Node => cell !== undefined)
  const railOf = (stage: StageView) => cellsOf(stage).map(textOf)

  for (const stage of stages) {
    for (const cell of cellsOf(stage)) expect([cell.type, cell.props?.wrap, [...textOf(cell)].length]).toEqual(['Text', undefined, 1])
  }

  expect(stages.map(stage => terminalRows(stage.body))).toEqual([1 + 2 + 4 + 1, 1 + 2 + 3 + 5 + 1, 1 + 2 + 1])
  for (const stage of stages.slice(0, -1)) {
    expect(railOf(stage).length).toBe(terminalRows(stage.body))
    expect(railOf(stage).slice(1).every(cell => cell === '│')).toBe(true)
  }
  expect(railOf(stages[2] as StageView)).toEqual(['○'])

  await ui.press({ key: 'stage:S6 Stages board' })
  const closed = stagesOf(await ui.drawn())[0] as StageView
  expect(closed.box).toBeUndefined()
  expect(textOf(closed.rail)).toBe('◆│')
  await ui.unmount()
})

test('the user turn has its own purple node and word as a raw color every surface draws, blocked wins over it, and in work and done keep the worker bar colors', async ($, on) => {
  const text = '## U\n- [x] a\n- [U] b\n## B\n- [U] c\n- [!] d\n## W\n- [>] e\n## D\n- [x] f\n## N\n- [ ] g\n'
  await start($, on, onStages({ 'stages.md': text }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())

    expect(stages.map(stage => [stage.node, stage.nodeColor])).toEqual([
      ['◆', USER_PURPLE],
      ['✗', 'error'],
      ['◉', 'success'],
      ['●', 'ide'],
      ['○', 'inactive'],
    ])
    expect(stages.map(stage => [stage.word, stage.wordColor])).toEqual([
      ['your turn', USER_PURPLE],
      ['blocked', 'error'],
      ['in work', 'success'],
      ['', undefined],
      ['', undefined],
    ])
    await ui.unmount()
  }
})

test('a task linked to a working worker shows the worker card inside the stage box under the task, on every surface, while the file mark stays', async ($, on) => {
  await start($, on, onStages({ 'stages.md': PLAN, 'jump.md': JUMP_WORKER.replace('Icon: 🎯', 'Icon: 🎯\nModel: Opus 5.5 · high') }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())
    const tasks = stages.flatMap(stage => stage.tasks)
    const at = tasks.findIndex(task => task.line === '◉ T7.1 Jump keys and window layout')
    const card = tasks[at]?.card
    const cardBox = tasks[at]?.texts[1]
    const wrap = surface === 'terminal' ? 'truncate-end' : 'wrap'

    expect(nodesOf(stages[1]?.box).includes(cardBox as Node)).toBe(true)
    expect(card?.lines).toEqual(['🎯', 'T7.1 Jump keys', 'Opus 5.5 · high', 'Steps 1/2', 'bind the keys', 'input lag in the editor'])
    expect([card?.colors['Opus 5.5 · high'], card?.colors['bind the keys'], card?.colors['input lag in the editor'], card?.bar]).toEqual(['inactive', undefined, 'claude', 'success'])
    expect(outerTexts(cardBox).filter(text => text.props?.wrap !== 'clip').every(text => text.props?.wrap === wrap || /^Steps /.test(textOf(text)))).toBe(true)
    expect(outerTexts(cardBox).find(text => textOf(text) === 'T7.1 Jump keys')?.props?.bold).toBe(true)
    expect([cardBox?.props?.flexDirection, cardBox?.props?.flexWrap]).toEqual(['row', 'nowrap'])
    expect([asNode(cardBox?.children?.[1])?.props?.flexShrink, asNode(cardBox?.children?.[1])?.props?.minWidth]).toEqual([1, 0])
    expect(tasks[at + 1]?.line).toBe('○ T7.2 Role colors')
    expect(tasks[at + 1]?.under).toEqual([])
    expect(tasks.filter(task => task.card !== undefined).length).toBe(1)
    await ui.unmount()
  }
})

test('a stale or blocked linked worker keeps its card with its state line, and a done one shrinks to the one small line', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf(
    {
      'stages.md': { text: '## A\n- [>] a @Slow one\n- [!] b @Stuck one\n- [x] c @Done one\n', mtimeMs: nowMs },
      's.md': { text: '# Slow one\nIcon: 🧪\nNow: wait\n- [x] 1. a\n- [ ] 2. b\n', mtimeMs: nowMs - 20 * MINUTE },
      'b.md': { text: '# Stuck one\nIcon: 🔍\nNow: Blocked: no key\n', mtimeMs: nowMs - MINUTE },
      'd.md': { text: DONE_WORKER.replace('# T6.1 Stages board', '# Done one'), mtimeMs: nowMs - MINUTE },
    },
    { tab: 'stages' },
  )
  await start($, on, disk, nowMs)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [stale, blocked, done] = stagesOf(await ui.drawn()).flatMap(stage => stage.tasks)

    expect(stale?.card?.lines).toEqual(['🧪', 'Slow one', 'Steps 1/2', 'stale 20m · wait'])
    expect([stale?.card?.colors['stale 20m · wait'], stale?.card?.bar]).toEqual(['claude', 'claude'])
    expect(blocked?.card?.lines).toEqual(['🔍', 'Stuck one', 'Blocked: no key'])
    expect(blocked?.card?.colors['Blocked: no key']).toBe('error')
    expect(done?.card).toBeUndefined()
    expect(done?.under).toEqual(['🧱 1/1 · Done'])
    expect(done?.underColors).toEqual(['ide'])
    await ui.unmount()
  }
})

test('a linked worker that ends shrinks from its card to the one small line live', async ($, on) => {
  const disk = onStages({ 'stages.md': PLAN, 'jump.md': JUMP_WORKER })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const jump = async () =>
    stagesOf(await ui.drawn())
      .flatMap(stage => stage.tasks)
      .find(one => one.line === '◉ T7.1 Jump keys and window layout')

  expect((await jump())?.card?.lines[1]).toBe('T7.1 Jump keys')
  disk.files.set('jump.md', { text: JUMP_WORKER.replace('Now: bind the keys', 'Now: Done').replace(/^Slow:.*\n/m, ''), mtimeMs: 3000 })
  await clock.advance(1500)
  expect((await jump())?.card).toBeUndefined()
  expect((await jump())?.under).toEqual(['🎯 1/2 · Done'])
  expect((await jump())?.underColors).toEqual(['ide'])
  await ui.unmount()
})

test('on the terminal a card with a model line, a stale card and a blocked card with no steps keep the rail one cell per row', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf(
    {
      'stages.md': { text: '## A\n- [>] a @Full one\n- [!] b @Stuck one\n- [>] c @Slow one\n## B\n- [ ] d\n', mtimeMs: nowMs },
      'f.md': { text: '# Full one\nIcon: 🧪\nModel: Opus 5.5 · high\nNow: run\nSlow: slow disk\n- [x] 1. a\n- [ ] 2. b\n', mtimeMs: nowMs - MINUTE },
      'b.md': { text: '# Stuck one\nNow: Blocked: no key\n', mtimeMs: nowMs - MINUTE },
      's.md': { text: '# Slow one\nIcon: ⌨️\nModel: Sonnet\nNow: wait\n- [ ] 1. a\n', mtimeMs: nowMs - 20 * MINUTE },
    },
    { tab: 'stages' },
  )
  await start($, on, disk, nowMs)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const [first] = stagesOf(await ui.drawn())
  const rail = (first?.rail.children ?? []).map(textOf)

  expect(terminalRows(first?.body)).toBe(1 + 2 + 3 + (1 + 1 + 2 + 1 + 1) + (1 + 1) + (1 + 1 + 2 + 1) + 1)
  expect(rail.length).toBe(terminalRows(first?.body))
  expect(rail.slice(1).every(cell => cell === '│')).toBe(true)
  await ui.unmount()
})

test('on the terminal no text in the Stages tab carries a wrap setting that cuts a whole text, cards included', async ($, on) => {
  await start($, on, onStages({ 'stages.md': PLAN, 'jump.md': JUMP_WORKER.replace('Icon: 🎯', 'Icon: 🎯\nModel: Opus 5.5 · high'), 'board.md': DONE_WORKER }))
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 30 } })
  const tree = await ui.drawn()
  const texts = stagesOf(tree).flatMap(stage => outerTexts(stage.box))
  const isSteps = (text: Node) => /^Steps \d+\/\d+$/.test(textOf(text))

  expect(texts.filter(isSteps).length).toBe(1)
  for (const text of texts) {
    if (text.props?.wrap === 'clip') expect([...textOf(text)].length).toBe(1)
    else if (!isSteps(text)) expect(text.props?.wrap).toBe('truncate-end')
  }
  await ui.unmount()
})

test('a link with no worker card shows the task alone', async ($, on) => {
  await start($, on, onStages({ 'stages.md': PLAN, 'P.md': PLAIN_WORKER }))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const outline = outlineOf(stagesOf(await ui.drawn()))
  const at = outline.indexOf('  ✓ T6.1 Build the board')

  expect(outline[at + 1]).toBe('  ◆ T6.2 Look at the live board')
  expect(outline.some(line => line.includes('write the parser'))).toBe(false)
  await ui.unmount()
})

test('the timeline follows the file live and does not read it again while its time and size stay the same', async ($, on) => {
  const disk = onStages({ 'stages.md': PLAN })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const outline = async () => outlineOf(stagesOf(await ui.drawn()))
  const reads = () => disk.reads.filter(name => name === 'stages.md').length
  const readsAtStart = reads()

  await clock.advance(1500)
  await clock.advance(1500)
  expect(reads()).toBe(readsAtStart)

  disk.files.set('stages.md', { text: PLAN.replace('- [ ] T7.2 Role colors', '- [x] T7.2 Role colors'), mtimeMs: 5000 })
  await clock.advance(1500)
  expect(reads()).toBe(readsAtStart + 1)
  expect(await outline()).toContain('  ✓ T7.2 Role colors')

  disk.files.set('stages.md', { text: `${PLAN}## S8 New\n- [ ] T8.1 Later\n`, mtimeMs: 5000 })
  await clock.advance(1500)
  expect(await outline()).toContain('  ○ T8.1 Later')

  disk.files.delete('stages.md')
  await clock.advance(1500)
  expect(stagesOf(await ui.drawn())).toEqual([])
  expect((await ui.find({ type: 'Text', text: /^No stages file/ }))?.text).toBe('No stages file at .ok/stages.md')
  await ui.unmount()
})

test('a done stage starts as one line with no box, the stage in work starts open, and the toggle opens and closes any stage', async ($, on) => {
  await start($, on, onStages({ 'stages.md': FOLDS }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const outline = async () => outlineOf(stagesOf(await ui.drawn()))

    expect(await outline()).toEqual(['● S5 Old work 2/2 ▸', '◉ S6 Now 0/1 | in work ▾', '  ◉ c'])
    expect(stagesOf(await ui.drawn())[0]?.box).toBeUndefined()

    await ui.press({ key: 'stage:S5 Old work' })
    expect(await outline()).toEqual(['● S5 Old work 2/2 ▾', '  ✓ a', '  ✓ b', '◉ S6 Now 0/1 | in work ▾', '  ◉ c'])

    await ui.press({ key: 'stage:S5 Old work' })
    await ui.press({ key: 'stage:S6 Now' })
    expect(await outline()).toEqual(['● S5 Old work 2/2 ▸', '◉ S6 Now 0/1 | in work ▸'])

    await ui.press({ key: 'stage:S6 Now' })
    await ui.unmount()
  }
})

test('in a long plan the done stages take one line each and no stage name is bold', async ($, on) => {
  const done = Array.from({ length: 6 }, (_, index) => `## S${index}\n- [x] a${index}\n- [x] b${index}\n`).join('')
  await start($, on, onStages({ 'stages.md': `${done}## S6 Now\n- [>] c\n## S7 Next\n- [ ] d\n## S8 Mine\n- [U] e\n` }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())
    const headers = stages.map(stage => asNode(stage.body.children?.[0]))

    expect(stages.filter(stage => stage.box === undefined).length).toBe(6)
    expect(outlineOf(stages).length).toBe(6 + 2 + 2 + 2)
    expect(headers.flatMap(header => nodesOf(header)).filter(node => node.props?.bold === true).map(textOf)).toEqual([])
    await ui.unmount()
  }
})

test('a stage id takes the color of its node and the rest of the name is bright, and a name with no id is bright as a whole', async ($, on) => {
  const plan = '## S1 Built\n- [x] a\n## S2 Building\n- [>] b\n## S3 Mine\n- [U] c\n## S4 Stuck\n- [!] d\n## S5 Later\n- [ ] e\n## Extras\n- [ ] f\n'
  await start($, on, onStages({ 'stages.md': plan }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())
    const partsOf = (stage: StageView) => {
      const name = nodesOf(asNode(stage.body.children?.[0])).find(node => node.type === 'Text' && /\d+\/\d+$/.test(textOf(node)))
      return (name?.children ?? []).map(asNode).map(part => [textOf(part), part?.props?.color, part?.props?.dimColor])
    }

    expect(stages.map(partsOf)).toEqual([
      [['S1 ', 'ide', undefined], ['Built', undefined, undefined], [' 1/1', undefined, true]],
      [['S2 ', 'success', undefined], ['Building', undefined, undefined], [' 0/1', undefined, true]],
      [['S3 ', USER_PURPLE, undefined], ['Mine', undefined, undefined], [' 0/1', undefined, true]],
      [['S4 ', 'error', undefined], ['Stuck', undefined, undefined], [' 0/1', undefined, true]],
      [['S5 ', 'inactive', undefined], ['Later', undefined, undefined], [' 0/1', undefined, true]],
      [['Extras', undefined, undefined], [' 0/1', undefined, true]],
    ])
    await ui.unmount()
  }
})

test('every task text but the user turn now is the quiet color and not bold, and the user turn now is bright', async ($, on) => {
  await start($, on, onStages({ 'stages.md': '## S1\n- [x] a\n- [>] b\n- [ ] c\n- [!] d\n- [u] e\n- [U] T1.6 f\n' }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [stage] = stagesOf(await ui.drawn())
    const lines = stage?.tasks.map(task => task.texts[0]) ?? []

    expect(lines.map(line => [textOf(line), line?.props?.color, line?.props?.bold])).toEqual([
      ['a', 'inactive', undefined],
      ['b', 'inactive', undefined],
      ['c', 'inactive', undefined],
      ['d', 'inactive', undefined],
      ['e', 'inactive', undefined],
      ['T1.6 f', undefined, undefined],
    ])
    await ui.unmount()
  }
})

test('one empty row sits after each stage but the last on every surface, and on the terminal the rail runs through it', async ($, on) => {
  await start($, on, onStages({ 'stages.md': '## S1 Done\n- [x] a\n## S2 Now\n- [>] b\n## S3 Next\n- [ ] c\n' }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const stages = stagesOf(await ui.drawn())

    expect(stages.map(stage => stage.body.props?.paddingBottom)).toEqual([1, 1, undefined])
    if (surface === 'terminal') {
      expect(stages.map(stage => (stage.rail.children ?? []).map(textOf).join(''))).toEqual(['●│', '◉││││', '○'])
      expect(stages.map(stage => terminalRows(stage.body))).toEqual([1 + 1, 1 + 3 + 1, 1 + 3])
    }
    await ui.unmount()
  }
})

test('no stage header is a button: names are plain text and the only control per stage is a dim plain toggle', async ($, on) => {
  await start($, on, onStages({ 'stages.md': PLAN, 'jump.md': JUMP_WORKER }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const tree = await ui.drawn()
    const buttons = nodesOf(tree).filter(node => node.type === 'Button')

    for (const stage of stagesOf(tree)) {
      expect(nodesOf(stage.body).filter(node => node.type === 'Button')).toEqual([stage.toggle])
      expect(nodesOf(stage.box).some(node => node.type === 'Button')).toBe(false)
    }
    for (const button of buttons) {
      expect([button.props?.plain, button.props?.dimColor, button.props?.variant]).toEqual([true, true, undefined])
      expect(button.children ?? []).toEqual([])
    }
    await ui.unmount()
  }
})

test('on desktop, VS Code and mobile long names, notes, tasks and worker lines wrap inside boxes that can shrink to a narrow pane', async ($, on) => {
  const long = 'word '.repeat(30).trim()
  const plan = `## S1 ${long}\n${long}\n- [U] ${long} @T7.1 Jump keys\n`
  await start($, on, onStages({ 'stages.md': plan, 'jump.md': JUMP_WORKER.replace('Now: bind the keys', `Now: ${long}`) }))

  for (const surface of GRAPHICAL) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 30 } })
    const tree = await ui.drawn()
    const [stage] = stagesOf(tree)
    const texts = outerTexts(tree).filter(node => textOf(node).includes(long))
    const name = asNode(asNode(asNode(stage?.body.children?.[0])?.children?.[0])?.children?.[0])
    const word = asNode(asNode(asNode(stage?.body.children?.[0])?.children?.[0])?.children?.[1])
    const column = asNode(stage?.box?.children?.[1])?.children?.map(asNode)[1]

    expect(texts.length).toBe(4)
    for (const text of texts) expect(text.props?.wrap ?? 'wrap').toBe('wrap')
    for (const box of [stage?.body, name, column]) expect([box?.props?.flexShrink, box?.props?.minWidth]).toEqual([1, 0])
    expect(asNode(stage?.body.children?.[0])?.children?.map(child => asNode(child)?.props?.flexWrap)).toEqual(['wrap', undefined])
    expect(word?.props?.flexShrink).toBe(0)
    expect(textOf(word)).toBe('your turn')
    expect(asNode(word?.children?.[0])?.props?.wrap).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /^1 stage/ }))?.props.wrap).toBeUndefined()
    expect(nodesOf(tree).some(node => typeof node.props?.width === 'number' && (node.props.width as number) > 2)).toBe(false)
    await ui.unmount()
  }
})

test('on the terminal every timeline line is one row cut at its end, and the state word sits beside the cut name in a box that never shrinks', async ($, on) => {
  const long = 'word '.repeat(30).trim()
  await start($, on, onStages({ 'stages.md': `## S1 ${long}\n${long}\n- [U] ${long}\n` }))

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 30 } })
  const [stage] = stagesOf(await ui.drawn())
  const header = asNode(asNode(stage?.body.children?.[0])?.children?.[0])
  const texts = outerTexts(stage?.body).filter(node => textOf(node).includes(long))

  expect(header?.props?.flexWrap).toBe('nowrap')
  expect(asNode(header?.children?.[1])?.props?.flexShrink).toBe(0)
  expect(stage?.word).toBe('your turn')
  expect(texts.length).toBe(3)
  for (const text of texts) expect(text.props?.wrap).toBe('truncate-end')
  await ui.unmount()
})

test('the Workers tab draws the chart at the bottom of the pane, with no timeline, while a stages file exists', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf({
    'stages.md': { text: PLAN, mtimeMs: nowMs },
    'd1.md': { text: '# D\nNow: Done\n', mtimeMs: nowMs - 5 * MINUTE },
    'r1.md': { text: PLAIN_WORKER, mtimeMs: nowMs - 4 * MINUTE },
    'b1.md': { text: '# B\nNow: Blocked: x\n', mtimeMs: nowMs - 1 * MINUTE },
  })
  await start($, on, disk, nowMs)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const root = asNode(await ui.drawn())
  const cards = asNode(root?.children?.[1])

  expect(workerNames(await ui.drawn())).toEqual(['d1', 'r1', 'b1'])
  expect(cards?.children?.length).toBe(5)
  expect((await ui.findAll({ type: 'Text', text: /^[├└]─$/ })).length).toBe(3)
  expect(root?.props?.justifyContent).toBe('space-between')
  expect(stagesOf(root as RenderElement)).toEqual([])
  await ui.unmount()
})

test('on the terminal a worker icon that a terminal may draw narrower than the layout counts becomes a plain mark, on both tabs and in the small line of a done worker', async ($, on) => {
  const keyboard = String.fromCodePoint(0x2328, 0xfe0f)
  const worker = JUMP_WORKER.replace('Icon: 🎯', `Icon: ${keyboard}`)
  const done = DONE_WORKER.replace('Icon: 🧱', `Icon: ${keyboard}`)
  const disk = onStages({ 'stages.md': PLAN, 'jump.md': worker, 'board.md': done })
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const tasks = stagesOf(await ui.drawn()).flatMap(stage => stage.tasks)
    const task = tasks.find(one => one.line === '◉ T7.1 Jump keys and window layout')
    const built = tasks.find(one => one.line === '✓ T6.1 Build the board')
    const icon = surface === 'terminal' ? '•' : keyboard

    expect(task?.card?.lines[0]).toBe(icon)
    expect(built?.under).toEqual([`${icon} 1/1 · Done`])
    await ui.press({ key: 'tab:workers' })
    expect(rowsOf(await ui.drawn()).map(row => textOf(row).slice(2, 2 + icon.length))).toEqual([icon, icon])
    await openCards(ui)
    expect(cardsOf(await ui.drawn()).map(card => card.lines[0])).toEqual([icon, icon])
    await ui.press({ key: 'tab:stages' })
    await ui.unmount()
  }
})

test('the user turn node, state word and task mark all carry the same raw purple on every surface', async ($, on) => {
  await start($, on, onStages({ 'stages.md': '## U\n- [U] mine\n' }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [stage] = stagesOf(await ui.drawn())

    expect([stage?.nodeColor, stage?.wordColor, stage?.tasks[0]?.markColor]).toEqual([USER_PURPLE, USER_PURPLE, USER_PURPLE])
    expect(USER_PURPLE).toMatch(/^#[0-9a-f]{6}$/)
    await ui.unmount()
  }
})

test('a task that waits for the user has a bold name after a plain T<n>.<n> id, is bold as a whole with no such id, and every other task is plain', async ($, on) => {
  const plan = '## U\n- [U] T6.6 Look at version 0.4.1\n- [U] mine\n- [U] T6 not an id\n- [>] T7.1 theirs\n- [x] old\n- [ ] later\n- [!] T7.3 stuck\n'
  await start($, on, onStages({ 'stages.md': plan }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [stage] = stagesOf(await ui.drawn())
    const lines = stage?.tasks.map(task => task.texts[0]) ?? []
    const boldOf = (line: Node | undefined) => nodesOf(line).filter(node => node.type === 'Text' && node.props?.bold === true).map(textOf)

    expect(stage?.tasks.map(task => task.line)).toEqual([
      '◆ T6.6 Look at version 0.4.1',
      '◆ mine',
      '◆ T6 not an id',
      '◉ T7.1 theirs',
      '✓ old',
      '○ later',
      '✗ T7.3 stuck',
    ])
    expect(lines.map(boldOf)).toEqual([['Look at version 0.4.1'], ['mine'], ['T6 not an id'], [], [], [], []])
    expect(lines[0]?.props?.bold).toBeUndefined()
    expect(lines[0]?.props?.wrap).toBe(surface === 'terminal' ? 'truncate-end' : 'wrap')
    await ui.unmount()
  }
})

test('a user task that is not due yet has a purple empty diamond and a plain name, and leaves its stage next with no state word', async ($, on) => {
  await start($, on, onStages({ 'stages.md': '## S1 Done but mine later\n- [x] T1.1 built\n- [u] T1.2 Play it later\n## S2 Mine now\n- [U] T2.1 Play it now\n' }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [later, now] = stagesOf(await ui.drawn())
    const boldOf = (line: Node | undefined) => nodesOf(line).filter(node => node.type === 'Text' && node.props?.bold === true).map(textOf)
    const laterTask = later?.tasks[1]
    const nowTask = now?.tasks[0]

    expect([later?.node, later?.word, later?.nodeColor]).toEqual(['○', '', 'inactive'])
    expect([laterTask?.line, laterTask?.markColor]).toEqual(['◇ T1.2 Play it later', USER_PURPLE])
    expect(boldOf(laterTask?.texts[0])).toEqual([])
    expect([now?.node, now?.word]).toEqual(['◆', 'your turn'])
    expect([nowTask?.line, nowTask?.markColor]).toEqual(['◆ T2.1 Play it now', USER_PURPLE])
    expect(boldOf(nowTask?.texts[0])).toEqual(['Play it now'])
    await ui.unmount()
  }
})

test('hide completed keeps both user marks, and on the terminal the empty diamond is a text glyph of one cell like the filled one', async ($, on) => {
  const disk = onStages({ 'stages.md': '## S1\n- [x] T1.1 built\n- [u] T1.2 later\n- [U] T1.3 now\n' })
  disk.store.hideStages = true
  await start($, on, disk)

  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const [stage] = stagesOf(await ui.drawn())
  expect(stage?.tasks.map(task => task.line)).toEqual(['◇ T1.2 later', '◆ T1.3 now'])
  for (const glyph of ['◇', '◆']) expect([glyph.length, /\p{Emoji_Presentation}/u.test(glyph), /\p{Extended_Pictographic}/u.test(glyph)]).toEqual([1, false, false])
  await ui.unmount()
})
