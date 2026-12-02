import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On, RenderElement } from 'claude-code'

import { WORKERS_0_4_1 } from './workers-0.4.1'
import { MINUTE, PANE, ROOT, SURFACES, asNode, cardsOf, diskOf, fakeEngine, freshDiskOf, textOf } from './fake'
import type { Disk, Node } from './fake'

const FULL = `# Login tests
Icon: 🧪
Model: Opus 5.5 High
Now: rerun test 3 of 8
Slow: the server starts late
- [x] 1. Read
- [x] 2. Run
- [ ] 3. Rewrite
- [ ] 4. Report
`

const BARE = `# Plain worker
Now: write the parser
- [x] 1. Read
- [ ] 2. Parse
- [ ] 3. Draw
`

const DONE = `# Finished worker
Now: Done
- [x] 1. Read
`

const BLOCKED = `# Blocked worker
Now: Blocked: no network
- [ ] 1. Read
`

async function start($: Parameters<TestBody>[0], on: On, disk: Disk, nowMs: number) {
  const clock = mock.clock(on, { now: nowMs })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

test('a card shows icon, title, model, bar, Now and Slow, on every surface', async ($, on) => {
  await start($, on, diskOf({ 'L1.md': { text: FULL, mtimeMs: 1000 } }), 2000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [card] = cardsOf(await ui.drawn())

    expect(card?.lines).toEqual([
      '🧪',
      'Login tests',
      'Opus 5.5 High',
      'Steps 2/4',
      'rerun test 3 of 8',
      'the server starts late',
    ])
    expect(card?.colors['Opus 5.5 High']).toBe('inactive')
    expect(card?.colors['the server starts late']).toBe('claude')
    expect(card?.colors['rerun test 3 of 8']).toBeUndefined()
    await ui.unmount()
  }
})

test('a card with no Icon, Model or Slow line shows the default icon, a plain mark on the terminal, and no empty rows', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 } }), 2000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const [card] = cardsOf(await ui.drawn())

    expect(card?.lines).toEqual([surface === 'terminal' ? '•' : '⚙️', 'Plain worker', 'Steps 1/3', 'write the parser'])
    expect(await ui.find({ type: 'Text', text: /Next:|Problems/ })).toBeUndefined()
    await ui.unmount()
  }
})

test('an empty Slow line draws no Slow row', async ($, on) => {
  const text = BARE.replace('Now: write the parser', 'Now: write the parser\nSlow:   ')
  await start($, on, diskOf({ 'P.md': { text, mtimeMs: 1000 } }), 2000)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(cardsOf(await ui.drawn())[0]?.lines).toEqual(['⚙️', 'Plain worker', 'Steps 1/3', 'write the parser'])
  await ui.unmount()
})

test('bar colors follow the state: green running, blue done, red blocked, orange stale', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf({
    'run.md': { text: BARE, mtimeMs: nowMs - MINUTE },
    'done.md': { text: DONE, mtimeMs: nowMs - 2 * MINUTE },
    'blocked.md': { text: BLOCKED, mtimeMs: nowMs - 3 * MINUTE },
    'stale.md': { text: BARE.replace('Plain worker', 'Stale worker'), mtimeMs: nowMs - 20 * MINUTE },
  })
  await start($, on, disk, nowMs)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const colors = Object.fromEntries(cardsOf(await ui.drawn()).map(card => [card.name, card.bar]))

    expect(colors).toEqual({ run: 'success', done: 'ide', blocked: 'error', stale: 'claude' })
    await ui.unmount()
  }
})

test('the Now line of a done or blocked worker takes the state color and a stale one says how long', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf({
    'done.md': { text: DONE, mtimeMs: nowMs - MINUTE },
    'blocked.md': { text: BLOCKED, mtimeMs: nowMs - MINUTE },
    'stale.md': { text: BARE, mtimeMs: nowMs - 20 * MINUTE },
  })
  await start($, on, disk, nowMs)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const cards = Object.fromEntries(cardsOf(await ui.drawn()).map(card => [card.name, card]))
  expect(cards.done?.colors.Done).toBe('ide')
  expect(cards.blocked?.colors['Blocked: no network']).toBe('error')
  expect(cards.stale?.lines).toContain('stale 20m · write the parser')
  expect(cards.stale?.colors['stale 20m · write the parser']).toBe('claude')
  await ui.unmount()
})

const ALIGN_FILES = (nowMs: number) => ({
  'd1.md': { text: DONE, mtimeMs: nowMs - 5 * MINUTE },
  'd2.md': { text: DONE, mtimeMs: nowMs - 3 * MINUTE },
  'r1.md': { text: BARE, mtimeMs: nowMs - 4 * MINUTE },
  'b1.md': { text: BLOCKED, mtimeMs: nowMs - 1 * MINUTE },
  'r2.md': { text: BARE, mtimeMs: nowMs - 6 * MINUTE },
})

const BOTTOM_ORDER = ['d1', 'd2', 'r2', 'r1', 'b1']
const TOP_ORDER = ['b1', 'r1', 'r2', 'd2', 'd1']

async function alignLabel(ui: { find: (query: { key: string }) => Promise<{ props: Record<string, unknown> } | undefined> }) {
  return (await ui.find({ key: 'align' }))?.props.label
}

function rootOf(tree: RenderElement): Node {
  return asNode(tree) ?? {}
}

function columnOf(tree: RenderElement): (Node | undefined)[] {
  return (asNode(rootOf(tree).children?.[1])?.children ?? []).map(asNode)
}

function isDivider(node: Node | undefined, surface: string): boolean {
  if (surface === 'terminal') return node?.type === 'Text' && node.props?.color === 'subtle' && /^─+$/.test(textOf(node))
  const height = Number(node?.props?.height)
  const margin = Number(node?.props?.marginY)
  return node?.type === 'Box' && node.props?.backgroundColor === 'subtle' && height <= 0.1 && Math.abs(height + 2 * margin - 1) < 0.001
}

test('with no stored value the default is top alignment, and the switch flips to bottom and back', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = freshDiskOf(ALIGN_FILES(nowMs), { tab: 'workers', hideWorkers: false })
  await start($, on, disk, nowMs)
  expect(disk.store.align).toBeUndefined()

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const names = async () => cardsOf(await ui.drawn()).map(card => card.name)

    expect(await names()).toEqual(TOP_ORDER)
    expect(await alignLabel(ui)).toBe('Align: top')

    await ui.press({ key: 'align' })
    expect(await names()).toEqual(BOTTOM_ORDER)
    expect(await alignLabel(ui)).toBe('Align: bottom')
    expect(disk.store.align).toBe('bottom')

    await ui.press({ key: 'align' })
    expect(await names()).toEqual(TOP_ORDER)
    expect(disk.store.align).toBe('top')
    await ui.unmount()
  }
})

test('a stored bottom alignment from an earlier session still wins over the top default', async ($, on) => {
  const nowMs = 60 * MINUTE
  await start($, on, freshDiskOf(ALIGN_FILES(nowMs), { tab: 'workers', hideWorkers: false, align: 'bottom' }), nowMs)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(BOTTOM_ORDER)
  expect(await alignLabel(ui)).toBe('Align: bottom')
  await ui.unmount()
})

test('the stored alignment from an earlier session is used at start', async ($, on) => {
  const nowMs = 60 * MINUTE
  await start($, on, diskOf(ALIGN_FILES(nowMs), { align: 'top' }), nowMs)

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(TOP_ORDER)
  expect(await alignLabel(ui)).toBe('Align: top')
  await ui.unmount()
})

test('the align control is a quiet dim button with no fill, in the top row just before Hide completed, and only on the Workers tab', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 } }), 2000)
  const buttonsIn = (node: Node | undefined): string[] =>
    node?.type === 'Button' ? [String(node.props?.key)] : (node?.children ?? []).flatMap(child => buttonsIn(asNode(child)))

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const control = await ui.find({ key: 'align' })
    const topRow = asNode(rootOf(await ui.drawn()).children?.[0])

    expect(control?.type).toBe('Button')
    expect(control?.props.dimColor).toBe(true)
    expect(control?.props.plain).toBe(true)
    expect(control?.props.variant).toBeUndefined()
    expect(buttonsIn(topRow)).toEqual(['tab:stages', 'align', 'hide:workers'])
    await ui.press({ key: 'tab:stages' })
    expect(await ui.find({ key: 'align' })).toBeUndefined()
    await ui.press({ key: 'tab:workers' })
    await ui.unmount()
  }
})

test('the Workers tab draws no summary line and no count of hidden workers', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 }, 'D.md': { text: DONE, mtimeMs: 1000 } }, { hideWorkers: true }), 2000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['P'])
    expect(await ui.find({ type: 'Text', text: /workers?\b.*·|hidden/ })).toBeUndefined()
    expect(asNode(rootOf(await ui.drawn()).children?.[1])?.children?.length).toBe(1)
    await ui.unmount()
  }
})

test('bottom alignment fills the docked pane and pushes the cards to its bottom edge', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 } }), 2000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const root = rootOf(await ui.drawn())

    expect(root.props?.minHeight).toBe(surface === 'terminal' ? 60 : 59)
    expect(root.props?.justifyContent).toBe('space-between')
    await ui.unmount()
  }
})

test('top alignment and an inline pane do not fill the height', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 } }, { align: 'top' }), 2000)
  const top = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(rootOf(await top.drawn()).props?.minHeight).toBeUndefined()
  await top.press({ key: 'align' })
  expect(rootOf(await top.drawn()).props?.minHeight).toBe(59)
  await top.unmount()

  const inline = await $.ui.mount({ ...PANE, surface: 'vscode', props: { ...PANE.props, placement: 'inline' } })
  expect(rootOf(await inline.drawn()).props?.minHeight).toBeUndefined()
  await inline.unmount()
})

const ICONS = ['🧪', '🖥️', '🎯', '🌐', '🔍', '⚙️', '']

test('every icon sits in the same fixed left column that never wraps', async ($, on) => {
  const files = Object.fromEntries(
    ICONS.map((icon, index) => [
      `w${index}.md`,
      { text: `# A long title that will not fit in a narrow pane
Icon: ${icon}
Now: x
- [ ] 1. a
`, mtimeMs: 1000 + index },
    ]),
  )
  await start($, on, diskOf(files), 5000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 30 } })
    const rows = columnOf(await ui.drawn()).filter(node => typeof node?.props?.key === 'string')

    expect(rows.length).toBe(ICONS.length)
    for (const row of rows) {
      const [iconBox, textBox] = (row?.children ?? []).map(asNode)
      expect(row?.props?.flexDirection).toBe('row')
      expect(row?.props?.flexWrap).toBe('nowrap')
      expect([iconBox?.props?.width, iconBox?.props?.minWidth, iconBox?.props?.flexShrink]).toEqual([4, 4, 0])
      expect([textBox?.props?.minWidth, textBox?.props?.flexShrink]).toEqual([0, 1])
    }
    const icons = cardsOf(await ui.drawn()).map(card => card.lines[0])
    const drawnAs = (icon: string) => (surface === 'terminal' && !['🧪', '🎯', '🌐', '🔍'].includes(icon) ? '•' : icon === '' ? '⚙️' : icon)
    expect([...icons].sort()).toEqual(ICONS.map(drawnAs).sort())
    await ui.unmount()
  }
})

test('every text line of a card is cut to one line, never wrapped', async ($, on) => {
  const long = 'word '.repeat(40).trim()
  const text = `# ${long}
Icon: 🧪
Model: ${long}
Now: ${long}
Slow: ${long}
- [ ] 1. a
`
  await start($, on, diskOf({ 'L.md': { text, mtimeMs: 1000 } }), 2000)

  for (const surface of ['terminal', 'desktop', 'vscode'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface, props: { ...PANE.props, bodyColumns: 30 } })
    const texts = await ui.findAll({ type: 'Text', text: new RegExp(`^${long}$`) })

    expect(texts.length).toBe(4)
    for (const one of texts) expect(one.props.wrap).toBe('truncate-end')
    await ui.unmount()
  }
})

test('a thin dim divider sits between cards and never above the first or below the last', async ($, on) => {
  const nowMs = 60 * MINUTE
  await start($, on, diskOf(ALIGN_FILES(nowMs)), nowMs)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const align of ['Align: bottom', 'Align: top']) {
      expect(await alignLabel(ui)).toBe(align)
      const column = columnOf(await ui.drawn())
      const kinds = column.map(node => (isDivider(node, surface) ? 'line' : typeof node?.props?.key === 'string' ? 'card' : 'other'))

      expect(kinds).toEqual(['card', 'line', 'card', 'line', 'card', 'line', 'card', 'line', 'card'])
      expect(asNode(rootOf(await ui.drawn()).children?.[1])?.props?.gap).toBeUndefined()
      await ui.press({ key: 'align' })
    }
    await ui.unmount()
  }
})

test('one card draws no divider', async ($, on) => {
  await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 1000 } }), 2000)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(columnOf(await ui.drawn()).length).toBe(1)
    await ui.unmount()
  }
})

test('a new file appears, a changed file updates and a deleted file goes away', async ($, on) => {
  const disk = diskOf({ 'L1.md': { text: FULL, mtimeMs: 500 } })
  const clock = await start($, on, disk, 1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  const names = async () => cardsOf(await ui.drawn()).map(card => card.name)
  expect(await names()).toEqual(['L1'])

  disk.files.set('P.md', { text: BARE, mtimeMs: 900 })
  await clock.advance(1500)
  expect(await names()).toEqual(['L1', 'P'])

  disk.files.delete('L1.md')
  await clock.advance(1500)
  expect(await names()).toEqual(['P'])

  disk.files.set('P.md', { text: BARE.replace('- [ ] 2.', '- [x] 2.'), mtimeMs: 2000 })
  await clock.advance(1500)
  expect(cardsOf(await ui.drawn())[0]?.lines).toContain('Steps 2/3')
  await ui.unmount()
})

test('a worker that has not changed for a long time turns stale', async ($, on) => {
  const clock = await start($, on, diskOf({ 'P.md': { text: BARE, mtimeMs: 0 } }), 0)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(cardsOf(await ui.drawn())[0]?.bar).toBe('success')

  await clock.advance(16 * MINUTE)
  const [card] = cardsOf(await ui.drawn())
  expect(card?.bar).toBe('claude')
  expect(card?.lines).toContain('stale 16m · write the parser')
  await ui.unmount()
})

test('an empty folder and a missing folder both show No workers', async ($, on) => {
  const disk = diskOf({})
  const clock = await start($, on, disk, 1000)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect((await ui.find({ type: 'Text', text: /^No workers$/ }))?.props.dimColor).toBe(true)

  disk.files.set('L1.md', { text: FULL, mtimeMs: 900 })
  await clock.advance(1500)
  expect(cardsOf(await ui.drawn()).length).toBe(1)

  disk.isMissing = true
  await clock.advance(1500)
  expect((await ui.find({ type: 'Text', text: /^No workers$/ }))?.props.dimColor).toBe(true)
  expect(cardsOf(await ui.drawn()).length).toBe(0)
  await ui.unmount()
})

test('the workers command opens the Okay pane on its Workers tab', async ($, on) => {
  await start($, on, diskOf({}), 1000)
  const answer = await $.command.run({
    command: 'ok-workers',
    args: '',
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 120 },
  })

  expect(answer.text).toBe('Okay pane opened on Workers.')
})

test('the Workers tab draws each card exactly as version 0.4.1 drew it, on every surface', async ($, on) => {
  const nowMs = 60 * MINUTE
  const disk = diskOf({
    'w.md': { text: '# Working one\nIcon: 🧪\nModel: Opus 5.5 · high\nNow: run it\nSlow: slow disk\n- [x] 1. a\n- [ ] 2. b\n- [ ] 3. c\n', mtimeMs: nowMs - MINUTE },
    's.md': { text: '# Stale one\nIcon: ⌨️\nNow: wait\n- [x] 1. a\n', mtimeMs: nowMs - 20 * MINUTE },
    'b.md': { text: '# Blocked one\nNow: Blocked: no key\n', mtimeMs: nowMs - 2 * MINUTE },
    'd.md': { text: '# Done one\nIcon: 🎯\nModel: Sonnet\nNow: Done\n- [x] 1. a\n', mtimeMs: nowMs - 3 * MINUTE },
  })
  await start($, on, disk, nowMs)
  const keyed = (value: unknown): Node[] => {
    const node = asNode(value)
    if (!node) return []
    if (node.type === 'Box' && typeof node.props?.key === 'string') return [node]
    return (node.children ?? []).flatMap(keyed)
  }

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(keyed(await ui.drawn())).toEqual(WORKERS_0_4_1[surface] as unknown as Node[])
    await ui.unmount()
  }
})
