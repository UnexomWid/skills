import { expect, mock, test } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'
import type { TestBody } from 'claude-code/testing'

import { branchesOf, field, modelOf, rulesOf, titleOf } from '../hooks/chart'
import { toWorker } from '../hooks/parse'
import { OK, PANE, ROOT, SURFACES, asNode, cardsOf, diskOf, fakeEngine, freshDiskOf, lineText, openCards, rowButtonOf, rowsOf, stagesOf, textOf, workerNames } from './fake'
import type { Disk, Node } from './fake'

const SETTINGS = OK + '/models.json'
const RULES = JSON.stringify([
  ['fable', '', 'claude'],
  ['opus', '', 'claude'],
  ['robin', 'Robin', 'ide'],
  ['zed', 'Other', 'error'],
  ['birdco-4-wren-high', 'Wren 4', 'success'],
])

async function start($: Parameters<TestBody>[0], on: On, disk: Disk) {
  const clock = mock.clock(on, { now: 1000 })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

function nodes(value: unknown): Node[] {
  const node = asNode(value)
  return node ? [node, ...(node.children ?? []).flatMap(nodes)] : []
}

function arrows(tree: RenderElement) {
  return rowsOf(tree).map(row => textOf(row).replace('─', '▶').split('▶')[0] + '▶')
}

test('Main shows the session model, then its own step effort, and drops the effort on a model change', async ($, on) => {
  const disk = diskOf({})
  disk.elsewhere.set(SETTINGS, { text: RULES, mtimeMs: 1 })
  let model = 'claude-fable-5-2[1m]'
  on('session.model', () => ({ value: model }))
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: 'ok', toolUses: [], usage: null, stopReason: null }
  })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(textOf(await ui.drawn())).toContain('◆MainFable 5.2 0 agents ●0 run ●0 done ●0 blockedNo workers')
  const step = { model: 'claude-fable-5-2', turnId: 't', index: 0, messageCount: 1 }
  const response = await $.turn.step({ ...step, effort: 'high' }).next()
  expect(response.done && response.value.answer).toBe('ok')
  await $.turn.step({ ...step, agentId: 'child', effort: 'low' }).next()
  await clock.advance(1500)
  expect(textOf(await ui.drawn())).toContain('◆MainFable 5.2 · high')
  expect((await ui.find({ type: 'Text', text: /^Fable 5.2$/ }))?.props.color).toBe('claude')
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.advance(1500)
  expect(textOf(await ui.drawn())).toContain('◆MainFable 5.2 · high')
  model = 'claude-opus-5-5'
  await clock.advance(1500)
  expect(textOf(await ui.drawn())).toContain('◆MainOpus 5.5 0 agents ●0 run ●0 done ●0 blockedNo workers')
  await ui.unmount()
})

test('the spawn caller and a Parent line in a main prompt make a chain under Main on all surfaces', async ($, on) => {
  const disk = diskOf({}, { align: 'top' })
  let count = 0
  on('agent.spawn', () => ({ model: 'claude-opus-5-5', agentId: 'a' + ++count }))
  const clock = await start($, on, disk)
  const spawn = {
    subagentType: 'general-purpose', provider: { plugin: 'engine', tier: 'core' },
    parentModel: 'claude-fable-5-2', background: true, fork: false, prompt: 'Read this.',
  } as const
  await $.agent.spawn({ ...spawn, tool_use_id: '1', description: 'First' })
  await $.agent.spawn({ ...spawn, tool_use_id: '2', description: 'Second', parentAgentId: 'a1' })
  await $.agent.spawn({ ...spawn, tool_use_id: '3', description: 'Third', prompt: 'Review.\r\nParent: a2\r\nIcon: 🔍' })
  expect([...disk.files.values()].map(file => file.text.match(/^Parent: (.+)$/m)?.[1])).toEqual([undefined, 'a1', 'a2'])
  await clock.advance(1500)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const tree = await ui.drawn()
    expect(await ui.find({ type: 'Text', text: /^Main$/ })).toBeDefined()
    expect(rowsOf(tree).map(row => lineText(row).match(/First|Second|Third/)?.[0])).toEqual(['First', 'Second', 'Third'])
    expect(arrows(tree)).toEqual(['└▶', '  └▶', '    └▶'])
    expect(textOf(tree)).not.toContain('Parent:')
    await ui.unmount()
  }
})

test('hidden done branches retain every ancestor of a live outside worker, with rails through open cards', async ($, on) => {
  const disk = freshDiskOf({
    'one.md': { text: '# First\nAgent: a1\nNow: Done\n- [x] 1. a', mtimeMs: 4 },
    'two.md': { text: '# Second\nAgent: a2\nParent: a1\nNow: Done', mtimeMs: 3 },
    'gone.md': { text: '# Leaf\nParent: a1\nNow: Done', mtimeMs: 2 },
    'other.md': { text: '# Other\nParent: unknown\nNow: Done', mtimeMs: 1 },
    'ext.md': { text: '# Review\nIcon: 🌠\nModel: zed-6.3-robin · high\nAgent: ext123\nParent: a2\nNow: Reading\nSlow: disk\n- [ ] 1. a', mtimeMs: 5 },
  }, { tab: 'workers' })
  disk.elsewhere.set(SETTINGS, { text: RULES, mtimeMs: 1 })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const tree = await ui.drawn()
  expect(workerNames(tree)).toEqual(['one', 'two', 'ext'])
  expect(textOf(tree)).toContain('5 agents ●1 run ●4 done ●0 blocked')
  await openCards(ui)
  const cards = cardsOf(await ui.drawn())
  expect(cards.map(card => card.name)).toEqual(['one', 'two', 'ext'])
  expect(cards[0]?.bar).toBe('ide')
  expect(cards[1]?.colors.Done).toBe('ide')
  expect(cards[2]?.lines).toEqual(['🌠', 'Review', 'Robin · high', 'Steps 0/1', 'Reading', 'disk'])
  expect(cards[2]?.bar).toBe('success')
  expect(arrows(tree)).toEqual(['└▶', '  └▶', '    └▶'])
  const rails = nodes(await ui.drawn()).filter(node => node.props?.width === 2 && textOf(node).startsWith('│'))
  expect(rails.map(textOf)).toEqual(['││││', '││'])
  await ui.press({ key: 'hide:workers' })
  expect(workerNames(await ui.drawn())).toEqual(['one', 'two', 'ext', 'gone', 'other'])
  expect(arrows(await ui.drawn())).toEqual(['├▶', '│ ├▶', '│ │ └▶', '│ └▶', '└▶'])
  expect(textOf(await ui.drawn())).toContain('5 agents ●1 run ●4 done ●0 blocked')
  await ui.press({ key: 'hide:workers' })
  disk.files.set('ext.md', { text: '# Review\nParent: a2\nNow: Done', mtimeMs: 6 })
  await clock.advance(1500)
  expect(cardsOf(await ui.drawn())).toEqual([])
  expect(arrows(await ui.drawn())).toEqual([])
  await ui.unmount()
})

test('project rules color only chart names, preserve effort and state, and refresh without touching Stages', async ($, on) => {
  const disk = diskOf({
    'stages.md': { text: '## S1 Work\n- [>] T1.1 Run @Run', mtimeMs: 1 },
    'run.md': { text: '# Run\nModel: zed-6.3-robin · high\nNow: Blocked: key', mtimeMs: 1 },
    'plan.md': { text: '# Plan\nModel: birdco-4-wren-high\nNow: Reading', mtimeMs: 2 },
    'test.md': { text: '# Test\nModel: Opus 5.5 · medium\nNow: Testing', mtimeMs: 3 },
  })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await openCards(ui)
  const raw = 'zed-6.3-robin · high'
  expect(cardsOf(await ui.drawn())[0]?.colors[raw]).toBe('inactive')
  disk.elsewhere.set(SETTINGS, { text: RULES, mtimeMs: 1 })
  await clock.advance(1500)
  for (const [name, color] of [['Robin', 'ide'], ['Wren 4', 'success'], ['Opus 5.5', 'claude']]) {
    expect((await ui.find({ type: 'Text', text: new RegExp('^' + name + '$') }))?.props.color).toBe(color)
  }
  const cards = cardsOf(await ui.drawn())
  expect(cards[0]?.colors['Robin · high']).toBe('inactive')
  expect(cards[0]?.colors['Blocked: key']).toBe('error')
  expect(cards[1]?.lines).toContain('Wren 4')
  expect(cards[2]?.lines).toContain('Opus 5.5 · medium')
  await ui.press({ key: 'tab:stages' })
  expect(stagesOf(await ui.drawn())[0]?.tasks[0]?.card?.colors[raw]).toBe('inactive')
  await ui.press({ key: 'tab:workers' })
  disk.elsewhere.delete(SETTINGS)
  await clock.advance(1500)
  expect(cardsOf(await ui.drawn())[0]?.colors[raw]).toBe('inactive')
  await ui.unmount()
})

test('a narrow chart shows the immediate parent beyond the last rail and keeps the root line to the next sibling', async ($, on) => {
  const disk = diskOf({
    'one.md': { text: '# First\nAgent: a1', mtimeMs: 1 },
    'two.md': { text: '# Second\nAgent: a2\nParent: a1', mtimeMs: 2 },
    'three.md': { text: '# Third\nAgent: a3\nParent: a2', mtimeMs: 3 },
    'four.md': { text: '# Fourth\nParent: a3', mtimeMs: 4 },
    'other.md': { text: '# Other', mtimeMs: 5 },
  })
  await start($, on, disk)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 26 } })
    const tree = await ui.drawn()
    expect(arrows(tree)).toEqual(['├▶', '│ └▶', '│   └▶', '│   └▶', '└▶'])
    expect(textOf(tree)).toContain('5 ●5r ●0d ●0b')
    expect(textOf(tree)).toContain('⋮ 2  Second')
    expect(textOf(tree)).toContain('⋮ 3  Third')
    await openCards(ui)
    const rails = nodes(await ui.drawn()).filter(node => node.props?.width === 2 && node.props.flexDirection === 'column')
    const spine = rails.filter(node => (node.children?.length ?? 0) > 0)
    expect(spine.length).toBe(7)
    if (surface === 'terminal') expect(spine.map(textOf)).toEqual(Array(7).fill('││'))
    else for (const rail of spine) expect(asNode(rail.children?.[0])?.props?.flexGrow).toBe(1)
    await ui.unmount()
  }
})

test('invalid rules and misses leave the stored model alone', () => {
  expect(rulesOf('{')).toEqual([])
  expect(rulesOf('[["", "All", "ide"], 1, ["abc", 2, null]]')).toEqual([])
  expect(modelOf('unknown · high', rulesOf(RULES))).toEqual({ name: 'unknown', suffix: ' · high', letter: 'H', color: undefined })
  expect(modelOf('Opus 5.5', rulesOf(RULES), { model: 'claude-opus-5-5', effort: 'low' })).toEqual({
    name: 'Opus 5.5', suffix: ' · low', letter: 'L', color: 'claude',
  })
})

test('a line shows the effort as 1 letter after the model name, and no letter for an unknown effort', () => {
  const letters = ['low', 'medium', 'high', 'xhigh', 'max', 'High', 'odd', ''].map(level =>
    modelOf('Opus 5.5', rulesOf(RULES), { model: 'claude-opus-5-5', effort: level }).letter)
  expect(letters).toEqual(['L', 'M', 'H', 'X', 'F', 'H', '', ''])
})

test('deep chains keep their immediate parents with bounded indentation and cycles lose no cards', () => {
  const chain = Array.from({ length: 1000 }, (_, i) => toWorker(String(i), 'Agent: a' + i + '\nParent: a' + (i - 1), 0, 0))
  const rows = branchesOf([...chain].reverse(), false, 2)
  expect(rows.length).toBe(1000)
  expect(rows[999]?.depth).toBe(1000)
  expect(rows[999]?.parent?.name).toBe('998')
  expect(rows[999]?.rails.length).toBe(2)
  const cycle = [toWorker('a', 'Agent: x\nParent: y', 0, 0), toWorker('b', 'Agent: y\nParent: x', 0, 0)]
  expect(branchesOf(cycle, false, 2).map(row => row.depth)).toEqual([1, 2])
})

function chartDisk() {
  const file = (head: string, done: number, total: number, mtimeMs: number) => ({
    text: head + '\n' + '- [x] step\n'.repeat(done) + '- [ ] step\n'.repeat(total - done),
    mtimeMs,
  })
  const disk = diskOf({
    'stages.md': { text: '## S47 Work\n- [>] T47.21 Telescope layout @T47.21 Telescope layout', mtimeMs: 1 },
    'scope.md': file('# T47.21 Telescope layout\nAgent: a\nIcon: 🔭\nModel: Opus 5.5 · high\nNow: Reading the layout', 4, 8, 1),
    'room.md': file('# S12 Attack on room 2\nParent: a\nAgent: b\nIcon: 💥\nModel: Robin 6.3\nNow: Checking the second room layout', 3, 6, 2),
    'probe.md': file('# Probe of the telescope\nParent: b\nIcon: 🧪\nModel: Sonnet 5.5\nNow: Testing the lens\nSlow: disk', 1, 3, 3),
    'view.md': file('# Second view\nParent: a\nIcon: 💠\nModel: birdco-4-wren-high\nNow: Reading', 2, 4, 4),
    'fix.md': file('# Briar Walk fixes\nIcon: 🌿\nModel: Opus 5.5\nNow: Blocked: key', 2, 7, 5),
    'end.md': file('# Done\nParent: b\nNow: Done', 2, 2, 6),
  }, { hideWorkers: true })
  disk.elsewhere.set(SETTINGS, { text: RULES.replace('"Robin"', '"Robin 6.3"'), mtimeMs: 1 })
  return disk
}

function cellsOf(row: Node | undefined): Node[] {
  return (row?.children ?? []).map(asNode).filter((child): child is Node => child !== undefined)
}

test('46 columns keep the model, bar and steps aligned at three depths and count hidden workers', async ($, on) => {
  await start($, on, chartDisk())
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 46 } })
    const tree = await ui.drawn()
    const rows = rowsOf(tree)
    expect(textOf(tree)).toContain('  6 agents  ● 4 run  ● 1 done  ● 1 blocked')
    expect(nodes(tree).filter(node => textOf(node) === '●').map(node => node.props?.color)).toEqual(['success', 'ide', 'error'])
    const color = (index: number, text: string) =>
      nodes(rows[index]).find(node => node.type === 'Text' && textOf(node).trim() === text)?.props?.color
    expect(color(0, 'Opus 5.5')).toBe('claude')
    expect(color(1, 'Robin 6.3')).toBe('ide')
    expect(color(3, 'Wren 4')).toBe('success')
    expect(color(0, 'H')).toBe('text')
    expect(color(4, '2/7')).toBe('error')
    expect(color(0, '4/8')).toBe('inactive')
    if (surface === 'terminal') {
      expect(rows.map(row => rowButtonOf(row)?.props?.label)).toEqual(rows.map(textOf))
      expect(rows.map(textOf)).toEqual([
        '├▶🔭 Telescope layout Opus 5.5 H   ███░░░ 4/8',
        '│ ├▶💥 Attack on roo… Robin 6.3    ███░░░ 3/6',
        '│ │ └▶🧪 Probe of th… Sonnet 5.5   ██░░░░ 1/3',
        '│ └▶💠 Second view    Wren 4       ███░░░ 2/4',
        '└▶🌿 Briar Walk fixes Opus 5.5     ██░░░░ 2/7',
      ])
      expect(color(0, '███')).toBe('success')
      expect(color(0, '░░░')).toBe('subtle')
      expect(color(4, '██')).toBe('error')
    } else {
      expect(rows.map(row => cellsOf(row).map(lineText))).toEqual([
        ['├─', '▸', '🔭', 'Telescope layout', 'Opus 5.5', 'H', '', '4/8'],
        ['│ ├─', '▸', '💥', 'Attack on room 2', 'Robin 6.3', '', '', '3/6'],
        ['│ │ └─', '▸', '🧪', 'Probe of the telescope', 'Sonnet 5.5', '', '', '1/3'],
        ['│ └─', '▸', '💠', 'Second view', 'Wren 4', '', '', '2/4'],
        ['└─', '▸', '🌿', 'Briar Walk fixes', 'Opus 5.5', '', '', '2/7'],
      ])
      const widths = rows.map(row => cellsOf(row).slice(4).map(cell => cell.props?.width))
      expect(widths).toEqual(Array(5).fill([11, 2, 6, 4]))
      expect(rows.map(row => cellsOf(cellsOf(row)[0]).map(cell => cell.props?.width))).toEqual([[2], [2, 2], [2, 2, 2], [2, 2], [2]])
      for (const row of rows) {
        const [wire, , , title] = cellsOf(row)
        expect(wire?.props?.mono).toBe(true)
        expect(title?.props?.flexGrow).toBe(1)
        expect(cellsOf(title)[0]).toMatchObject({ type: 'Text', props: { wrap: 'truncate-end' } })
        expect(rowButtonOf(row)?.props).toMatchObject({ label: '▸', plain: true, dimColor: true })
        expect(nodes(row).some(node => node.type === 'Text' && node.props?.mono === true)).toBe(false)
      }
      const bar = (index: number) => cellsOf(rows[index])[6]
      const fill = (index: number) => cellsOf(bar(index))[0]
      expect(bar(0)?.props).toMatchObject({ width: 6, backgroundColor: 'subtle' })
      expect(fill(0)?.props).toMatchObject({ width: 3, backgroundColor: 'success' })
      expect(fill(4)?.props).toMatchObject({ width: 6 * 2 / 7, backgroundColor: 'error' })
    }
    await ui.press({ key: 'hide:workers' })
    expect(workerNames(await ui.drawn())).toEqual(['scope', 'room', 'end', 'probe', 'view', 'fix'])
    const done = rowsOf(await ui.drawn())[2]
    if (surface === 'terminal') {
      expect(nodes(done).find(node => textOf(node) === '██████')?.props?.color).toBe('ide')
      expect(nodes(done).find(node => textOf(node).trim() === 'Done')?.props?.dimColor).toBe(true)
    } else {
      expect(cellsOf(cellsOf(done)[6])[0]?.props).toMatchObject({ width: 6, backgroundColor: 'ide' })
      expect(cellsOf(cellsOf(done)[3])[0]?.props?.dimColor).toBe(true)
      expect(cellsOf(cellsOf(rowsOf(await ui.drawn())[0])[3])[0]?.props?.dimColor).toBe(false)
    }
    await ui.press({ key: 'hide:workers' })
    await ui.unmount()
  }
})

test('90 columns give more space to the title and add a dim, clipped Now after the steps', async ($, on) => {
  await start($, on, chartDisk())
  const terminal = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 90 } })
  const rows = rowsOf(await terminal.drawn())
  expect(rows.map(textOf)).toEqual([
    '├▶🔭 Telescope layout               Opus 5.5 H   ███░░░ 4/8  Now: Reading the layout',
    '│ ├▶💥 Attack on room 2             Robin 6.3    ███░░░ 3/6  Now: Checking the second ro…',
    '│ │ └▶🧪 Probe of the telescope     Sonnet 5.5   ██░░░░ 1/3  Now: Testing the lens',
    '│ └▶💠 Second view                  Wren 4       ███░░░ 2/4  Now: Reading',
    '└▶🌿 Briar Walk fixes               Opus 5.5     ██░░░░ 2/7  Now: Blocked: key',
  ])
  expect(nodes(rows[1]).find(node => textOf(node).trim().startsWith('Now:'))?.props?.dimColor).toBe(true)
  await terminal.unmount()
  const vscode = await $.ui.mount({ ...PANE, surface: 'vscode', props: { ...PANE.props, bodyColumns: 90 } })
  const lines = rowsOf(await vscode.drawn())
  const now = cellsOf(lines[1])[8]
  expect(now?.props?.width).toBe(28)
  expect(cellsOf(now)[0]?.props).toMatchObject({ dimColor: true, wrap: 'truncate-end' })
  expect(textOf(now)).toBe('Now: Checking the second room layout')
  expect(lines.map(row => cellsOf(row).slice(4).map(cell => cell.props?.width))).toEqual(Array(5).fill([11, 2, 6, 4, 28]))
  await vscode.unmount()
})

test('the effort letter has its own color on every surface: L yellow, M orange, H white, X red, F purple', async ($, on) => {
  const levels = ['low', 'medium', 'high', 'xhigh', 'max', 'odd']
  const disk = diskOf(Object.fromEntries(levels.map((level, index) => [
    `${level}.md`, { text: `# W${index}\nModel: Opus 5.5 · ${level}\nNow: Reading`, mtimeMs: index + 1 },
  ])), { align: 'top' })
  disk.elsewhere.set(SETTINGS, { text: RULES, mtimeMs: 1 })
  await start($, on, disk)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const letters = rowsOf(await ui.drawn()).map(row =>
      nodes(row).find(node => node.type === 'Text' && /^[LMHXF]$/.test(textOf(node).trim()))?.props?.color)
    expect(letters).toEqual([undefined, '#a371f7', 'error', 'text', 'claude', 'warning'])
    await ui.unmount()
  }
})

test('a stale row counts as running, keeps its orange bar and leaves space for two-digit steps', async ($, on) => {
  const disk = diskOf({
    'run.md': { text: '# Run\nIcon: 🔭\nNow: Testing\n- [x] a\n- [ ] b', mtimeMs: 1 },
    'other.md': { text: '# Other\nIcon: 💠\nNow: Reading\n' + '- [ ] a\n'.repeat(12), mtimeMs: 2 },
  })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal', props: { ...PANE.props, bodyColumns: 46 } })
  await clock.advance(16 * 60 * 1000)
  const tree = await ui.drawn()
  expect(textOf(tree)).toContain('2 agents  ● 2 run  ● 0 done  ● 0 blocked')
  const rows = rowsOf(tree)
  expect(nodes(rows[0]).find(node => textOf(node) === '███')?.props?.color).toBe('claude')
  expect(rows.map(row => textOf(row).indexOf('/'))).toEqual([42, 42])
  expect(textOf(rows[1])).toContain('░░░░░░ 0/12')
  await ui.unmount()
})

test('wide glyphs and combining marks stay whole at a column boundary', () => {
  expect(field('工a', 4)).toBe('工a ')
  expect(field('a🔭b', 3)).toBe('a… ')
  expect(field('e\u0301ab', 2)).toBe('e\u0301…')
})

test('only a leading task or stage id followed by space drops from the row title', () => {
  expect(titleOf('T47.21 Blink with its own times')).toBe('Blink with its own times')
  expect(titleOf('S12 Build')).toBe('Build')
  for (const title of ['Blink times', 'T47 Blink', 'T47.2a Blink', 'T47.21.1 Blink', 'S12: Build', 'Read S12', 't1.2 Test']) {
    expect(titleOf(title)).toBe(title)
  }
})

test('pressing rows opens independent full cards across redraws and pressing again closes them', async ($, on) => {
  const disk = chartDisk()
  const clock = await start($, on, disk)
  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(cardsOf(await ui.drawn())).toEqual([])
    await ui.press({ key: 'worker:probe' })
    if (surface !== 'terminal') expect((await ui.find({ key: 'worker:probe' }))?.props.label).toBe('▾')
    expect(cardsOf(await ui.drawn())[0]?.lines).toEqual(['🧪', 'Probe of the telescope', 'Sonnet 5.5', 'Steps 1/3', 'Testing the lens', 'disk'])
    await ui.press({ key: 'worker:scope' })
    await ui.press({ key: 'tab:stages' })
    expect(stagesOf(await ui.drawn())[0]?.tasks[0]?.card?.lines[1]).toBe('T47.21 Telescope layout')
    await ui.press({ key: 'tab:workers' })
    await clock.advance(1500)
    const cards = cardsOf(await ui.drawn())
    expect(cards.map(card => card.name)).toEqual(['scope', 'probe'])
    expect(cards[0]?.lines).toEqual(['🔭', 'T47.21 Telescope layout', 'Opus 5.5 · high', 'Steps 4/8', 'Reading the layout'])
    await ui.press({ key: 'worker:scope' })
    expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['probe'])
    await ui.press({ key: 'worker:probe' })
    expect(cardsOf(await ui.drawn())).toEqual([])
    expect(workerNames(await ui.drawn())).toEqual(['scope', 'room', 'probe', 'view', 'fix'])
    await ui.unmount()
  }
})

