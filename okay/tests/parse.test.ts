import { expect, test } from 'claude-code/testing'

import { asAlign, flip, inOrder, parse, STALE_MS, toWorker } from '../hooks/parse'

const OLD_DONE_FILE = `# Login tests
Now: Done
- [x] 1. Read the test code
- [x] 2. Run the 5 input experiments
- [x] 3. Build the state dump
Problems:
- The old fixture is gone.
- Slow: this bullet is an old problem line
- [ ] an old box line under Problems
`

const WORKING_FILE = `# Docs cleanup
Now: rerun test 3 of 8
Slow: the server starts late, checking why
- [x] 1. Read the mod guide
- [x] 2. Find what the panel can draw
- [ ] 3. Write the parser
- [ ] 4. Write the pane
`

test('a file in progress gives the count, the Now line and the Slow line', () => {
  const worker = toWorker('PP', WORKING_FILE, 1000, 2000)

  expect(worker.title).toBe('Docs cleanup')
  expect([worker.done, worker.total]).toEqual([2, 4])
  expect(worker.now).toBe('rerun test 3 of 8')
  expect(worker.slow).toBe('the server starts late, checking why')
  expect(worker.state).toBe('working')
})

test('no Slow line gives an empty slow text', () => {
  const parsed = parse(WORKING_FILE.replace(/^Slow:.*\n/m, ''), 'P')

  expect(parsed.slow).toBe('')
  expect(parsed.now).toBe('rerun test 3 of 8')
})

test('an empty Slow line gives an empty slow text', () => {
  expect(parse('Now: x\nSlow:\n', 'P').slow).toBe('')
  expect(parse('Now: x\nSlow:    \n', 'P').slow).toBe('')
})

test('an old file with a Problems section parses and its problem lines are ignored', () => {
  const worker = toWorker('L1', OLD_DONE_FILE, 0, 60 * 60 * 1000)

  expect(worker.title).toBe('Login tests')
  expect(worker.now).toBe('Done')
  expect(worker.slow).toBe('')
  expect([worker.done, worker.total]).toEqual([3, 3])
  expect(worker.state).toBe('done')
})

test('a blocked file reads blocked even when old', () => {
  const text = WORKING_FILE.replace('Now: rerun test 3 of 8', 'Now: Blocked: no network')
  const worker = toWorker('X', text, 0, STALE_MS * 4)

  expect(worker.state).toBe('blocked')
  expect(worker.now).toBe('Blocked: no network')
})

test('an old file that is not done reads stale with its idle minutes', () => {
  const worker = toWorker('X', WORKING_FILE, 0, STALE_MS + 5 * 60 * 1000)

  expect(worker.state).toBe('stale')
  expect(worker.idleMinutes).toBe(20)
})

test('a file just under the stale age still reads working', () => {
  expect(toWorker('X', WORKING_FILE, 0, STALE_MS - 1).state).toBe('working')
})

test('an empty file falls back to its file name and zero boxes', () => {
  const worker = toWorker('T9', '', 0, 0)

  expect(worker.title).toBe('T9')
  expect([worker.done, worker.total, worker.now, worker.slow]).toEqual([0, 0, '', ''])
  expect(worker.state).toBe('working')
})

test('a file cut while it is written parses what is there', () => {
  const step4 = WORKING_FILE.indexOf('- [ ] 4')
  const cutInText = parse(WORKING_FILE.slice(0, step4 + 11), 'P')
  const cutInBox = parse(WORKING_FILE.slice(0, step4 + 4), 'P')
  const cutInSlow = parse(WORKING_FILE.slice(0, WORKING_FILE.indexOf('late')), 'P')

  expect([cutInText.done, cutInText.total]).toEqual([2, 4])
  expect([cutInBox.done, cutInBox.total]).toEqual([2, 3])
  expect(cutInSlow.slow).toBe('the server starts')
})

test('Windows line ends, upper case X and star bullets parse the same', () => {
  const parsed = parse('# W\r\nNow: go\r\nSlow: s\r\n* [X] 1. a\r\n* [ ] 2. b\r\n', 'W')

  expect([parsed.done, parsed.total, parsed.now, parsed.slow]).toEqual([1, 2, 'go', 's'])
})

test('Icon and Model lines are read in any order near the top', () => {
  const parsed = parse('# T\nModel: Opus 5.5 High\nNow: x\nIcon: 🧪\n- [ ] 1. a\n', 'T')

  expect([parsed.icon, parsed.model, parsed.now]).toEqual(['🧪', 'Opus 5.5 High', 'x'])
})

test('no Icon and no Model line give empty texts', () => {
  const parsed = parse(WORKING_FILE, 'P')

  expect([parsed.icon, parsed.model]).toEqual(['', ''])
})

test('an empty Icon or Model line gives an empty text', () => {
  const parsed = parse('Icon:\nModel:  \n', 'P')

  expect([parsed.icon, parsed.model]).toEqual(['', ''])
})

test('lines after an old Problems section still parse', () => {
  const parsed = parse('Problems:\n- p1\n\nNow: later\n- [ ] 1. a\n', 'x')

  expect([parsed.now, parsed.total]).toEqual(['later', 1])
})

test('the first Now and the first Slow line win', () => {
  const parsed = parse('- [ ] 1. a\nNow: first\nNow: second\nSlow: one\nSlow: two\n', 'x')

  expect([parsed.now, parsed.slow]).toEqual(['first', 'one'])
})

const at = (name: string, changedMs: number, now: string) => toWorker(name, `Now: ${now}`, changedMs, changedMs)

test('bottom alignment puts done workers above and the newest of each group lowest', () => {
  const list = [at('d1', 100, 'Done'), at('r1', 200, 'x'), at('d2', 300, 'Done'), at('b1', 400, 'Blocked: y'), at('r2', 50, 'x')]

  expect(inOrder(list, 'bottom').map(worker => worker.name)).toEqual(['d1', 'd2', 'r2', 'r1', 'b1'])
})

test('top alignment puts running workers on top and the newest of each group highest', () => {
  const list = [at('d1', 100, 'Done'), at('r1', 200, 'x'), at('d2', 300, 'Done'), at('b1', 400, 'Blocked: y'), at('r2', 50, 'x')]

  expect(inOrder(list, 'top').map(worker => worker.name)).toEqual(['b1', 'r1', 'r2', 'd2', 'd1'])
})

test('a stale worker counts as running for the order', () => {
  const stale = toWorker('s1', 'Now: x', 0, STALE_MS * 2)
  const done = at('d1', 10, 'Done')

  expect(stale.state).toBe('stale')
  expect(inOrder([stale, done], 'bottom').map(worker => worker.name)).toEqual(['d1', 's1'])
  expect(inOrder([stale, done], 'top').map(worker => worker.name)).toEqual(['s1', 'd1'])
})

test('the alignment flips both ways and a missing or bad stored value reads as top', () => {
  expect(flip('bottom')).toBe('top')
  expect(flip('top')).toBe('bottom')
  expect(asAlign('top')).toBe('top')
  expect(asAlign('bottom')).toBe('bottom')
  expect(asAlign(undefined)).toBe('top')
  expect(asAlign('running-first')).toBe('top')
})
