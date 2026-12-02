import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

import { PANE, ROOT, SURFACES, asNode, cardsOf, diskOf, fakeEngine, freshDiskOf, stagesOf, textOf } from './fake'
import type { Disk } from './fake'

const PLAN = `# Plan
## S1 Done
- [x] a
## S2 Now
- [>] b
`

const WORKER = `# Plain worker
Now: write the parser
- [x] 1. Read
- [ ] 2. Parse
`

const COMMAND = {
  args: '',
  origin: { kind: 'composer' },
  presentation: { isFullscreen: true, columns: 120 },
} as const

async function start($: Parameters<TestBody>[0], on: On, disk: Disk) {
  const clock = mock.clock(on, { now: 2000 })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

const twoFiles = (store: Record<string, unknown> = {}) =>
  diskOf({ 'stages.md': { text: PLAN, mtimeMs: 1000 }, 'P.md': { text: WORKER, mtimeMs: 1000 } }, store)

test('the pane opens at start titled Okay, and the five ok- commands are registered with no old cards- or unprefixed name', async ($, on) => {
  const disk = twoFiles()
  await start($, on, disk)

  expect(disk.titles).toEqual(['Okay'])
  expect(disk.commands).toEqual(['ok-init', 'ok-continue', 'ok-rules', 'ok-workers', 'ok-stages'])
  expect(disk.commands.every(name => name.startsWith('ok-'))).toBe(true)
  for (const old of ['cards-workers', 'cards-stages', 'workers', 'stages']) expect(disk.commands).not.toContain(old)
})

test('with no stored tab the pane starts on the Stages tab, the shown tab is bold text, and the other tab is a dim plain button', async ($, on) => {
  await start($, on, freshDiskOf({ 'stages.md': { text: PLAN, mtimeMs: 1000 }, 'P.md': { text: WORKER, mtimeMs: 1000 } }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const shown = await ui.find({ type: 'Text', text: /^Stages$/ })
    const other = await ui.find({ key: 'tab:workers' })

    expect([shown?.props.bold, shown?.props.underline]).toEqual([true, true])
    expect(await ui.find({ key: 'tab:stages' })).toBeUndefined()
    expect([other?.type, other?.props.label, other?.props.plain, other?.props.dimColor]).toEqual(['Button', 'Workers', true, true])
    expect(stagesOf(await ui.drawn()).map(stage => stage.title)).toEqual(['S2 Now 0/1'])
    expect(cardsOf(await ui.drawn())).toEqual([])
    await ui.unmount()
  }
})

test('Stages is the first tab and Workers the second, whichever tab is shown', async ($, on) => {
  await start($, on, twoFiles())
  const tabNames = (tree: unknown): string[] => {
    const node = asNode(tree)
    if (!node) return []
    if (node.type === 'Text' && node.props?.underline === true) return [textOf(node)]
    if (node.type === 'Button' && String(node.props?.key).startsWith('tab:')) return [String(node.props?.label)]
    return (node.children ?? []).flatMap(tabNames)
  }

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(tabNames(await ui.drawn())).toEqual(['Stages', 'Workers'])
    await ui.press({ key: 'tab:stages' })
    expect(tabNames(await ui.drawn())).toEqual(['Stages', 'Workers'])
    await ui.press({ key: 'tab:workers' })
    await ui.unmount()
  }
})

test('a press on a tab switches between the cards and the timeline and stores the choice', async ($, on) => {
  const disk = twoFiles()
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })

    await ui.press({ key: 'tab:stages' })
    expect(stagesOf(await ui.drawn()).map(stage => stage.title)).toEqual(['S1 Done 1/1', 'S2 Now 0/1'])
    expect(cardsOf(await ui.drawn())).toEqual([])
    expect(await ui.find({ key: 'align' })).toBeUndefined()
    expect((await ui.find({ type: 'Text', text: /^Stages$/ }))?.props.bold).toBe(true)
    expect(disk.store.tab).toBe('stages')

    await ui.press({ key: 'tab:workers' })
    expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['P'])
    expect(stagesOf(await ui.drawn())).toEqual([])
    expect(disk.store.tab).toBe('workers')
    await ui.unmount()
  }
})

test('the chosen tab survives the 1.5 s refresh while the files change', async ($, on) => {
  const disk = twoFiles()
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  await ui.press({ key: 'tab:stages' })

  disk.files.set('P.md', { text: WORKER.replace('- [ ] 2.', '- [x] 2.'), mtimeMs: 3000 })
  disk.files.set('stages.md', { text: PLAN.replace('- [>] b', '- [x] b'), mtimeMs: 3000 })
  await clock.advance(1500)
  await clock.advance(1500)

  expect(stagesOf(await ui.drawn()).map(stage => stage.title)).toEqual(['S1 Done 1/1', 'S2 Now 1/1'])
  expect(cardsOf(await ui.drawn())).toEqual([])
  await ui.unmount()
})

test('the tab stored by an earlier session is shown at start', async ($, on) => {
  await start($, on, twoFiles({ tab: 'stages' }))

  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })
  expect(stagesOf(await ui.drawn()).length).toBe(2)
  expect(await ui.find({ key: 'tab:workers' })).toBeDefined()
  await ui.unmount()
})

test('the stages command opens the pane on the Stages tab and the workers command on the Workers tab', async ($, on) => {
  const disk = twoFiles()
  await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })

  const stages = await $.command.run({ ...COMMAND, command: 'ok-stages' })
  expect(stages.text).toBe('Okay pane opened on Stages.')
  expect(stagesOf(await ui.drawn()).length).toBe(2)
  expect(disk.store.tab).toBe('stages')

  const workers = await $.command.run({ ...COMMAND, command: 'ok-workers' })
  expect(workers.text).toBe('Okay pane opened on Workers.')
  expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['P'])
  expect(disk.store.tab).toBe('workers')
  expect(disk.titles.every(title => title === 'Okay')).toBe(true)
  await ui.unmount()
})

test('the old Stages shown switch is gone from both tabs and its stored value hides nothing', async ($, on) => {
  await start($, on, twoFiles({ stages: false, tab: 'stages' }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const key of ['tab:workers', 'tab:stages']) {
      expect(await ui.find({ key: 'stages' })).toBeUndefined()
      expect((await ui.findAll({ type: 'Button' })).map(button => button.props.label)).not.toContainEqual(expect.stringMatching(/^Stages: /))
      expect(await ui.find({ type: 'Text', text: /Stages: (shown|hidden)/ })).toBeUndefined()
      await ui.press({ key })
    }
    expect(stagesOf(await ui.drawn()).length).toBe(2)
    await ui.unmount()
  }
})
