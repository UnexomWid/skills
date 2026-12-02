import { expect, test } from 'claude-code/testing'

import {
  blockOf,
  endNow,
  fileNameOf,
  folderOf,
  headOf,
  iconFromPrompt,
  isInjectOn,
  joinPath,
  readableModel,
  withModel,
  withNow,
} from '../hooks/spawn'

test('the model line reads well for aliases, full ids and effort', () => {
  expect(readableModel('opus', 'high')).toBe('Opus · high')
  expect(readableModel('claude-opus-5-5', undefined)).toBe('Opus 5.5')
  expect(readableModel('claude-sonnet-4-5-20250929', 'low')).toBe('Sonnet 4.5 · low')
  expect(readableModel('claude-opus-5-5[1m]', undefined)).toBe('Opus 5.5')
  expect(readableModel('claude-haiku-5', undefined)).toBe('Haiku 5')
  expect(readableModel('some-other-model', 'max')).toBe('some-other-model · max')
  expect(readableModel(undefined, 'high')).toBe('')
})

test('the head has the title, the optional icon and model, and Now: Starting', () => {
  expect(headOf({ title: 'Fix the  login\ntest', icon: '🔍', model: 'Opus · high' })).toBe(
    '# Fix the login test\nIcon: 🔍\nModel: Opus · high\nNow: Starting\n',
  )
  expect(headOf({ title: 'T', icon: '', model: '' })).toBe('# T\nNow: Starting\n')
})

test('the block names the path and every limit, and stays short', () => {
  const block = blockOf('/s/progress/x-1.md', true)

  for (const part of ['/s/progress/x-1.md', '5 to 12 steps', 'Each time a step ends, tick it `[x]`', 'before you start that step', '5 words, 32 characters', '6 words, 40 characters', 'Now: Done', 'Now: Blocked: <reason>', 'More work after the end', 'Icon:', 'Do not change the title or the Model line']) {
    expect(block).toContain(part)
  }
  expect(block.length).toBeLessThan(800)
  expect(blockOf('/s/p.md', false)).not.toContain('Icon:')
})

test('the icon comes only from a line of its own in the prompt', () => {
  expect(iconFromPrompt('Do it.\nIcon: 🧪\nMore')).toBe('🧪')
  expect(iconFromPrompt('  icon:   🌐  ')).toBe('🌐')
  expect(iconFromPrompt('Do it. Icon: 🧪')).toBe('')
  expect(iconFromPrompt('Icon:\n')).toBe('')
})

test('file names are a short slug of the description and the call id', () => {
  expect(fileNameOf('Fix the login test!', 'toolu_01ABCdef')).toBe('fix-the-login-test-abcdef.md')
  expect(fileNameOf('***', '')).toBe('agent-0.md')
  expect(fileNameOf('a'.repeat(60), 'x1').length).toBeLessThan(50)
})

test('the folder is .ok/progress with an .ok folder, else the scratchpad, else the project', () => {
  expect(folderOf('/repo', '/tmp/s', true)).toBe('/repo/.ok/progress')
  expect(folderOf('/repo', undefined, true)).toBe('/repo/.ok/progress')
  expect(folderOf('/repo', '/tmp/s', false)).toBe('/tmp/s/progress')
  expect(folderOf('/repo', undefined, false)).toBe('/repo/.claude/progress')
  expect(folderOf('C:\\repo', 'C:\\T\\s', false)).toBe('C:\\T\\s\\progress')
  expect(folderOf('C:\\repo', 'C:\\T\\s', true)).toBe('C:\\repo\\.ok\\progress')
  expect(joinPath('C:\\T\\progress\\', 'x.md')).toBe('C:\\T\\progress\\x.md')
})

test('the injection is on unless the setting says off', () => {
  expect(isInjectOn(undefined)).toBe(true)
  expect(isInjectOn('1')).toBe(true)
  for (const off of ['0', 'off', 'OFF', 'false', 'no']) expect(isInjectOn(off)).toBe(false)
})

test('the Now line is replaced, or added under the title when missing', () => {
  expect(withNow('# T\nNow: x\n- [ ] 1. a\n', 'Done')).toBe('# T\nNow: Done\n- [ ] 1. a\n')
  expect(withNow('# T\n- [ ] 1. a\n', 'Done')).toBe('# T\nNow: Done\n- [ ] 1. a\n')
  expect(withNow('', 'Done')).toBe('Now: Done\n')
})

test('the Model line is replaced, or added under the title and icon', () => {
  expect(withModel('# T\nModel: Opus\nNow: x\n', 'Opus 5.5')).toBe('# T\nModel: Opus 5.5\nNow: x\n')
  expect(withModel('# T\nIcon: 🧪\nNow: x\n', 'Haiku 5')).toBe('# T\nIcon: 🧪\nModel: Haiku 5\nNow: x\n')
  expect(withModel('# T\nNow: x\n', 'Haiku 5')).toBe('# T\nModel: Haiku 5\nNow: x\n')
})

test('an agent end sets Now only when the agent did not finish it', () => {
  expect(endNow('# T\nNow: Testing\n', 'answer')).toBe('Done')
  expect(endNow('# T\nNow: Testing\n', 'aborted')).toBe('Blocked: stopped')
  expect(endNow('# T\nNow: Testing\n', 'error')).toBe('Blocked: failed')
  expect(endNow('# T\nNow: Testing\n', 'refusal')).toBe('Blocked: failed')
  expect(endNow('# T\nNow: Done\n', 'aborted')).toBeUndefined()
  expect(endNow('# T\nNow: Blocked: x\n', 'answer')).toBeUndefined()
  expect(endNow('# T\n', 'answer')).toBe('Done')
})
