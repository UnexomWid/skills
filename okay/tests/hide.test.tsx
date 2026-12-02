import { expect, mock, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { On } from 'claude-code'

import { PANE, ROOT, SURFACES, asNode, cardsOf, diskOf, fakeEngine, freshDiskOf, outlineOf, stagesOf, textOf } from './fake'
import type { Disk } from './fake'

const PLAN = `# Plan
## S1 Old
- [x] a
## S2 Older
- [x] b
## S3 Now
- [x] c
- [x] d
- [>] e
- [U] f
## S4 Next
- [ ] g
`

const RUNNING = `# Runner
Now: work
- [ ] 1. a
`

const DONE = `# Finisher
Now: Done
- [x] 1. a
`

async function start($: Parameters<TestBody>[0], on: On, disk: Disk) {
  const clock = mock.clock(on, { now: 2000 })
  fakeEngine(on, disk)
  await $.session.start({ cwd: ROOT, surface: 'vscode', isInteractive: true })
  await clock.settle()
  return clock
}

const FILES = {
  'stages.md': { text: PLAN, mtimeMs: 1000 },
  'run.md': { text: RUNNING, mtimeMs: 1000 },
  'done1.md': { text: DONE, mtimeMs: 900 },
  'done2.md': { text: DONE, mtimeMs: 800 },
}

const diskWith = (store: Record<string, unknown> = {}) => diskOf(FILES, store)

test('with no stored choice each tab has a dim plain Hide completed toggle that says it is on, and done stages, tasks and cards are hidden', async ($, on) => {
  const disk = freshDiskOf(FILES)
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const tab of ['stages', 'workers'] as const) {
      const toggle = await ui.find({ key: `hide:${tab}` })
      expect([toggle?.type, toggle?.props.label, toggle?.props.plain, toggle?.props.dimColor, toggle?.props.variant]).toEqual([
        'Button',
        'Hide completed: on',
        true,
        true,
        undefined,
      ])
      if (tab === 'stages') expect(outlineOf(stagesOf(await ui.drawn()))).toEqual(['◆ S3 Now 2/4 | your turn ▾', '  ◉ e', '  ◆ f', '○ S4 Next 0/1 ▾', '  ○ g'])
      else expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['run'])
      await ui.press({ key: tab === 'stages' ? 'tab:workers' : 'tab:stages' })
    }
    await ui.unmount()
  }
  expect([disk.store.hideStages, disk.store.hideWorkers]).toEqual([undefined, undefined])
})

test('a stored off choice on each tab still wins over the on default', async ($, on) => {
  await start($, on, freshDiskOf(FILES, { hideStages: false, hideWorkers: false }))

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect((await ui.find({ key: 'hide:stages' }))?.props.label).toBe('Hide completed: off')
    expect(stagesOf(await ui.drawn()).length).toBe(4)
    await ui.press({ key: 'tab:workers' })
    expect((await ui.find({ key: 'hide:workers' }))?.props.label).toBe('Hide completed: off')
    expect(cardsOf(await ui.drawn()).length).toBe(3)
    await ui.press({ key: 'tab:stages' })
    await ui.unmount()
  }
})

test('each tab has a dim plain Hide completed toggle that says its state and shows off when stored off', async ($, on) => {
  await start($, on, diskWith())

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    for (const tab of ['workers', 'stages'] as const) {
      const toggle = await ui.find({ key: `hide:${tab}` })
      expect([toggle?.type, toggle?.props.label, toggle?.props.plain, toggle?.props.dimColor, toggle?.props.variant]).toEqual([
        'Button',
        'Hide completed: off',
        true,
        true,
        undefined,
      ])
      await ui.press({ key: tab === 'workers' ? 'tab:stages' : 'tab:workers' })
    }
    await ui.unmount()
  }
})

test('hiding completed stages drops done stages and done tasks, with no hidden count, no plan summary and no From line', async ($, on) => {
  const disk = diskWith({ tab: 'stages' })
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'hide:stages' })

    expect((await ui.find({ key: 'hide:stages' }))?.props.label).toBe('Hide completed: on')
    expect(outlineOf(stagesOf(await ui.drawn()))).toEqual(['◆ S3 Now 2/4 | your turn ▾', '  ◉ e', '  ◆ f', '○ S4 Next 0/1 ▾', '  ○ g'])
    expect(await ui.find({ type: 'Text', text: /^From / })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /hidden$/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /^Plan|stages ·|tasks/ })).toBeUndefined()
    expect(disk.store.hideStages).toBe(true)

    await ui.press({ key: 'hide:stages' })
    expect(stagesOf(await ui.drawn()).length).toBe(4)
    expect(await ui.find({ type: 'Text', text: /hidden$/ })).toBeUndefined()
    expect(disk.store.hideStages).toBe(false)
    await ui.unmount()
  }
})

test('hiding completed workers drops done cards with no hidden count and no summary line, and leaves the Stages toggle alone', async ($, on) => {
  const disk = diskWith()
  await start($, on, disk)

  for (const surface of SURFACES) {
    const ui = await $.ui.mount({ ...PANE, surface })
    await ui.press({ key: 'hide:workers' })

    expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['run'])
    expect(await ui.find({ type: 'Text', text: /hidden/ })).toBeUndefined()
    expect(await ui.find({ type: 'Text', text: /\d+ workers?\b|working ·|· \d+ done/ })).toBeUndefined()
    expect([disk.store.hideWorkers, disk.store.hideStages]).toEqual([true, false])

    await ui.press({ key: 'tab:stages' })
    expect((await ui.find({ key: 'hide:stages' }))?.props.label).toBe('Hide completed: off')
    expect(stagesOf(await ui.drawn()).length).toBe(4)
    await ui.press({ key: 'tab:workers' })

    await ui.press({ key: 'hide:workers' })
    expect(cardsOf(await ui.drawn()).length).toBe(3)
    await ui.unmount()
  }
})

test('both hide choices survive the 1.5 s refresh and come back in a new session', async ($, on) => {
  const disk = diskWith({ hideStages: true, hideWorkers: true })
  const clock = await start($, on, disk)
  const ui = await $.ui.mount({ ...PANE, surface: 'vscode' })

  disk.files.set('run.md', { text: RUNNING.replace('Now: work', 'Now: more work'), mtimeMs: 3000 })
  await clock.advance(1500)
  await clock.advance(1500)

  expect(cardsOf(await ui.drawn()).map(card => card.name)).toEqual(['run'])
  expect((await ui.find({ key: 'hide:workers' }))?.props.label).toBe('Hide completed: on')
  await ui.press({ key: 'tab:stages' })
  expect(stagesOf(await ui.drawn()).map(stage => stage.title)).toEqual(['S3 Now 2/4', 'S4 Next 0/1'])
  await ui.unmount()
})
