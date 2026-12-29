import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register, RenderSurface, Timer, TurnCompleteInput } from 'claude-code'

import type { Align, Board, Mark, RequestModel, Roster, Stage, Tab, Task, Worker, WorkerState } from '../types'
import { chartOf, field, modelOf, rulesOf, titleOf } from './chart'
import type { ChartCells, ChartRow } from './chart'
import { argsOf, okPathOf, promptOf, STATS_FILE, statsLineOf, withLine } from './okay'
import type { StatsLine } from './okay'
import { asAlign, asTab, flip, inOrder, terminalIcon, toWorker } from './parse'
import {
  agentOf,
  blockOf,
  endNow,
  fileNameOf,
  folderOf,
  headOf,
  iconFromPrompt,
  isInjectOn,
  joinPath,
  OK_FOLDER,
  parentFromPrompt,
  READ_ONLY_TYPES,
  readableModel,
  reportNameOf,
  REPORTS_FOLDER,
  withAgent,
  withModel,
  withNow,
} from './spawn'
import {
  isStageOpen,
  parseStages,
  STAGES_FILE,
  stageIdOf,
  stageKeyOf,
  stageStateOf,
  taskIdOf,
  workerFor,
  workerLineOf,
} from './stages'

const PANE = 'workers'
const TITLE = 'Okay'
const PROMPTS = 'prompts'
const POLL_MS = 1500
const ALIGN_KEY = 'align'
const TAB_KEY = 'tab'
const HIDE_STAGES_KEY = 'hideStages'
const HIDE_WORKERS_KEY = 'hideWorkers'
const BLUE = 'ide'
const ORANGE = 'claude'
const DEFAULT_ICON = '⚙️'
const ICON_COLUMNS = 4
const DIVIDER = 'subtle'
const RESUMED = 'Resumed'
const PURPLE = '#a371f7'
const RAIL_COLUMNS = 2
const LINE_COLUMNS = 0.25
const MARK_COLUMNS = 2
const STAGE_GAP = 1
const QUIET = 'inactive'
const NO_NAME = '(no stage)'
const TABS: readonly Tab[] = ['stages', 'workers']
const NO_OK = { text: `No ${OK_FOLDER} folder in this project. /ok-init makes one.` }
// The terminal draws a Progress as its label line with a bar line under it.
const TERMINAL_PROGRESS_ROWS = 2
const ICON_CELLS = 2
const BAR_ROWS = 0.25
const EFFORT_COLOR: Record<string, string> = { L: 'warning', M: ORANGE, H: 'text', X: 'error', F: PURPLE }
const STOP_TOKENS = 150_000
const AUTO_STOP = 'The context of this session reached 150,000 tokens.'

type CardLook = { wrap: 'truncate-end' | 'wrap'; iconColumns: number | undefined; model?: ReturnType<typeof modelOf> }

const WORKERS_LOOK: CardLook = { wrap: 'truncate-end', iconColumns: ICON_COLUMNS }

const EMPTY_ROSTER: Roster = { list: [], session: { model: '', effort: '' }, rules: [] }
const workers = atom({ plugin: 'okay', key: 'workers' } as const, EMPTY_ROSTER, { shape: 'workers-4' })
const alignment = atom({ plugin: 'okay', key: 'align' } as const, 'top' as Align)
const spawns = atom({ plugin: 'okay', key: 'spawns' } as const, {} as Record<string, string>)
const resumes = atom({ plugin: 'okay', key: 'resumes' } as const, {} as Record<string, number>)
const EMPTY_BOARD: Board = { path: '', hasOk: false, isFound: false, plan: { title: '', stages: [] } }
const board = atom({ plugin: 'okay', key: 'board' } as const, EMPTY_BOARD, { shape: 'board-4' })
const folds = atom({ plugin: 'okay', key: 'folds' } as const, {} as Record<string, boolean>)
const openWorkers = atom({ plugin: 'okay', key: 'openWorkers' } as const, {} as Record<string, boolean>)
const shownTab = atom({ plugin: 'okay', key: 'tab' } as const, 'stages' as Tab)
const hideStages = atom({ plugin: 'okay', key: 'hideStages' } as const, true)
const hideWorkers = atom({ plugin: 'okay', key: 'hideWorkers' } as const, true)

const BAR_COLOR: Record<WorkerState, string> = {
  working: 'success',
  done: BLUE,
  blocked: 'error',
  stale: ORANGE,
}

const ALIGN_LABEL: Record<Align, string> = {
  top: 'Align: top',
  bottom: 'Align: bottom',
}

const TAB_LABEL: Record<Tab, string> = { workers: 'Workers', stages: 'Stages' }

const MARK_COLOR: Record<Mark, string | undefined> = {
  done: BLUE,
  working: 'success',
  blocked: 'error',
  user: PURPLE,
  later: PURPLE,
  next: undefined,
}

const NODE: Record<Mark, string> = { done: '●', working: '◉', blocked: '✗', user: '◆', later: '○', next: '○' }
const TASK_MARK: Record<Mark, string> = { done: '✓', working: '◉', blocked: '✗', user: '◆', later: '◇', next: '○' }
const STATE_WORD: Record<Mark, string> = { done: '', working: 'in work', blocked: 'blocked', user: 'your turn', later: '', next: '' }

type Cached = { mtimeMs: number; size: number; text: string }

const cache = new Map<string, Cached>()
const efforts = new Map<string, string>()
const requests = new Map<string, RequestModel>()
const toolCalls = new Map<string, number>()
let lastJson = ''
let isPolling = false
let stagesStamp = ''
let appending: Promise<unknown> = Promise.resolve()
let ticker: Timer | undefined
let isStopSent = false

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    requests.clear()
    isStopSent = false
    await $.command.register({
      name: 'ok-init',
      description: 'Set up Okay in this project: the .ok folder, its rules, the handoff and the first stages',
      argumentHint: '<idea, text or doc paths>',
    })
    await $.command.register({
      name: 'ok-continue',
      description: 'Start a session as the orchestrator: read .ok and continue from the handoff',
    })
    await $.command.register({
      name: 'ok-rules',
      description: 'Replace .ok/RULES.md and the Okay tools in .ok/tools with this version of the plugin',
    })
    await $.command.register({
      name: 'ok-retro',
      description: 'Look back at the whole project with many workers, and write 1 HTML page with what to do better',
      argumentHint: '[what to look at more]',
    })
    await $.command.register({
      name: 'ok-stop',
      description: 'End the session: start no worker, wait for the running ones, write the handoff',
    })
    await $.command.register({
      name: 'ok-workers',
      description: 'Show the Okay pane on its Workers tab',
      immediate: true,
    })
    await $.command.register({
      name: 'ok-stages',
      description: 'Show the Okay pane on its Stages tab',
      immediate: true,
    })
    await loadAlign($).catch(() => undefined)
    await loadTab($).catch(() => undefined)
    await loadHides($).catch(() => undefined)
    ticker?.cancel()
    ticker = undefined
    await wake($)

    return next(e)
  })

  on('command.run', { command: 'ok-init' }, ($, e) => handOff($, 'ok-init', e.args))

  on('command.run', { command: 'ok-stop' }, async ($, e) => ((await wake($)) ? handOff($, 'ok-stop', e.args) : NO_OK))

  on('command.run', { command: 'ok-continue' }, async ($, e) => ((await wake($)) ? handOff($, 'ok-continue', e.args) : NO_OK))

  on('command.run', { command: 'ok-rules' }, async ($, e) => ((await wake($)) ? handOff($, 'ok-rules', e.args) : NO_OK))

  on('command.run', { command: 'ok-retro' }, async ($, e) => ((await wake($)) ? handOff($, 'ok-retro', e.args) : NO_OK))

  on('command.run', { command: 'ok-workers' }, async $ => ((await wake($)) ? openOn($, 'workers') : NO_OK))

  on('command.run', { command: 'ok-stages' }, async ($, e) => {
    if (!(await wake($))) return NO_OK
    const opened = await openOn($, 'stages')
    return e.args.trim() === '' ? opened : { text: `The stages file is always ${OK_FOLDER}/${STAGES_FILE}. ${opened.text}` }
  })

  on('turn.step', async function* ($, e, next) {
    requests.set(e.agentId ?? '', { model: e.model, effort: String(e.effort ?? '') })
    return yield* next(e)
  })

  on('tool.call', { tool: 'Agent' }, ($, e, next) => {
    if (e.tool === 'Agent' && e.effort !== undefined) efforts.set(e.tool_use_id, e.effort)
    return next(e)
  })

  on('tool.call', ($, e, next) => {
    if (e.agentId !== undefined) toolCalls.set(e.agentId, (toolCalls.get(e.agentId) ?? 0) + 1)
    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const callId = e.tool_use_id ?? ''
    const effort = efforts.get(callId)
    efforts.delete(callId)
    if (!(await wake($))) return next(e)

    if (e.resume !== undefined) {
      const resumed = await next(e)
      if (resumed.deny === undefined) await markResumed($, e.resume.agentId).catch(() => undefined)
      if (resumed.deny === undefined) await countResume($, e.resume.agentId).catch(() => undefined)
      return resumed
    }

    const isTracked = e.workflow === undefined && e.isTeammate !== true
    if (!isTracked || !isInjectOn(await $.env.get('AGENT_PROGRESS_INJECT'))) return next(e)

    const icon = iconFromPrompt(e.prompt)
    const parent = e.parentAgentId ?? parentFromPrompt(e.prompt)
    const guess = readableModel(e.model ?? (e.fork ? e.parentModel : undefined), effort)
    const path = await freePath($, e.description, callId)
    await $.fs.write(path, headOf({ title: e.description, icon, model: guess, parent }))

    const isReadOnly = READ_ONLY_TYPES.includes(e.subagentType)
    const report = isReadOnly ? undefined : await reportPath($, e.description)
    const started = await next(isReadOnly ? e : { ...e, prompt: e.prompt + blockOf(path, icon === '', report) })
    await afterSpawn($, path, started, guess, effort).catch(() => undefined)

    return started
  })

  on('turn.complete', async ($, e, next) => {
    const ended = await next(e)
    const isOn = await wake($)
    if (e.agentId !== undefined && isOn) await markEnd($, e.agentId, e).catch(() => undefined)
    if (e.agentId === undefined && isOn && !isStopSent && (await contextNow($)) >= STOP_TOKENS) {
      isStopSent = true
      await handOff($, 'ok-stop', AUTO_STOP)
    }
    if (e.agentId !== undefined) toolCalls.delete(e.agentId)
    return ended
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e)
    const { Box, Text, Button } = ui
    const tab = await read($, shownTab)
    const isHiding = tab === 'stages' ? await read($, hideStages) : await read($, hideWorkers)
    const align = await read($, alignment)
    const bar = (
      <Box flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={2}>
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {TABS.map(one =>
            one === tab ? (
              <Text bold underline wrap="clip">{TAB_LABEL[one]}</Text>
            ) : (
              <Button key={`tab:${one}`} label={TAB_LABEL[one]} plain dimColor onPress={() => setTab($, one)} />
            ),
          )}
        </Box>
        <Box flexDirection="row" flexWrap="wrap" columnGap={2}>
          {tab === 'workers' && <Button key="align" label={ALIGN_LABEL[align]} plain dimColor onPress={() => flipAlign($)} />}
          <Button
            key={`hide:${tab}`}
            label={`Hide completed: ${isHiding ? 'on' : 'off'}`}
            plain
            dimColor
            onPress={() => flipHide($, tab)}
          />
        </Box>
      </Box>
    )

    const { list, session, rules } = await read($, workers)
    if (tab === 'stages') {
      return (
        <Box flexDirection="column" gap={1}>
          {bar}
          {boardOf($, ui, e.surface, await boardNow($), await read($, folds), list, isHiding)}
        </Box>
      )
    }

    const columns = e.props.bodyColumns
    const { rows, modelWidth, cells } = chartOf(inOrder(list, align), isHiding, columns, rules)
    const opened = await read($, openWorkers)
    const root = modelOf('', rules, session)
    const isBottom = align === 'bottom'
    const room = e.surface === 'terminal' ? e.props.scroll.bodyRows : e.props.scroll.bodyRows - 1
    const isFilled = isBottom && e.props.placement === 'dock' && room > 0

    return (
      <Box
        flexDirection="column"
        gap={1}
        minHeight={isFilled ? room : undefined}
        justifyContent={isFilled ? 'space-between' : undefined}
      >
        {bar}
        <Box flexDirection="column">
          <Box flexDirection="row" flexWrap="nowrap" columnGap={2}>
            <Box flexDirection="row" flexShrink={0} columnGap={1}>
              <Text wrap="clip">◆</Text>
              <Text bold wrap="clip">Main</Text>
            </Box>
            {root.name !== '' && <Box flexShrink={1} minWidth={0}>{modelLine(ui, root, 'truncate-end')}</Box>}
          </Box>
          {countsOf(ui, list, columns)}
          {list.length === 0 && <Text dimColor>No workers</Text>}
          {rows.map(row => branchOf($, ui, e.surface, row, modelWidth, cells, opened))}
        </Box>
      </Box>
    )
  })
}

async function openOn($: EngineInterface, tab: Tab) {
  await setTab($, tab)
  await poll($)
  const opened = await $.ui.open({ id: PANE, title: TITLE })

  return { text: opened.isPlaced ? `Okay pane opened on ${TAB_LABEL[tab]}.` : `Okay pane waits: ${opened.reason}` }
}

// The usage of turn.complete sums every response of the turn. The session's context.tokens is the last response's input side alone.
async function contextNow($: EngineInterface) {
  return (await $.session.usage().catch(() => undefined))?.context.tokens ?? 0
}

async function handOff($: EngineInterface, name: string, args: string) {
  const path = joinPath($.plugin.root, PROMPTS, `${name}.md`)
  const template = await $.fs.read(path).catch(() => undefined)
  if (typeof template !== 'string') return { text: `/${name}: Okay cannot read its prompt file ${path}` }
  const text = promptOf(template, { plugin: $.plugin.root.replace(/\\/g, '/'), args: argsOf(args) })
  // A prompt.submit made inside a command.run hook is refused, as it would wait on the turn this hook holds.
  $.clock.after(0, () => void $.prompt.submit({ text, asUser: true }).catch(() => undefined))

  return { text: `/${name}: Okay hands the steps to Claude.`, isTextDisplayOnly: true } as const
}

async function poll($: EngineInterface) {
  if (isPolling) return
  isPolling = true
  try {
    const { root, folder, hasOk } = await placesNow($)
    const since = (await $.session.usage().catch(() => undefined))?.startedAt ?? 0
    const entries = await $.fs.list(folder).catch(() => [])
    const isFile = (entry: (typeof entries)[number]) => entry.kind === 'file'
    const isOfThisSession = (entry: (typeof entries)[number]) => entry.mtimeMs >= since
    const files = entries.filter(entry => isFile(entry) && isOfThisSession(entry) && entry.name.toLowerCase().endsWith('.md'))
    await pollStages($, root, hasOk)
    const models = okPathOf(root, 'models.json')
    const stat = hasOk ? await $.fs.stat(models).catch(() => undefined) : undefined
    const settings = stat?.kind === 'file' ? await readCached($, models, stat.mtimeMs, stat.size) : undefined
    const main = requests.get('')
    const model = (await $.session.model().catch(() => undefined)) ?? main?.model ?? ''
    const sameModel = main && readableModel(main.model, undefined) === readableModel(model, undefined)
    const kept = (await read($, workers)).session
    const keptEffort = !main && readableModel(kept.model, undefined) === readableModel(model, undefined) ? kept.effort : ''
    const session = { model, effort: sameModel ? main.effort : keptEffort }
    const nowMs = await $.clock.now()
    const found: Worker[] = []

    for (const file of files) {
      const text = await readCached($, joinPath(folder, file.name), file.mtimeMs, file.size)
      if (text === undefined) continue
      const worker = toWorker(file.name.replace(/\.md$/i, ''), text, file.mtimeMs, nowMs)
      const request = worker.agent ? requests.get(worker.agent) : undefined
      if (request) worker.request = request
      found.push(worker)
    }

    for (const path of cache.keys()) {
      if (path === models && settings !== undefined) continue
      if (!files.some(file => joinPath(folder, file.name) === path)) cache.delete(path)
    }

    const roster = { list: found, session, rules: settings ? rulesOf(settings) : [] }
    const json = JSON.stringify(roster)
    if (json === lastJson) return
    lastJson = json
    await update($, workers, () => roster)
  } finally {
    isPolling = false
  }
}

async function pollStages($: EngineInterface, root: string, hasOk: boolean) {
  const path = okPathOf(root, STAGES_FILE)
  const stat = hasOk ? await $.fs.stat(path).catch(() => undefined) : undefined
  const entry = stat?.kind === 'file' ? stat : undefined
  const stamp = entry ? `${path}|${entry.mtimeMs}|${entry.size}` : `${path}|${hasOk ? 'missing' : 'no-ok'}`
  if (stamp === stagesStamp) return
  const text = entry ? await $.fs.read(path).catch(() => undefined) : undefined
  const isFound = typeof text === 'string'
  if (entry && !isFound) return
  stagesStamp = stamp
  const next: Board = { path, hasOk, isFound, plan: parseStages(isFound ? text : '') }
  await update($, board, () => next)
}

function boardOf(
  $: EngineInterface,
  ui: ElementTable,
  surface: RenderSurface,
  view: Board,
  folded: Record<string, boolean>,
  list: readonly Worker[],
  isHiding: boolean,
) {
  const { Box, Text } = ui
  if (view.path === '') return false
  if (!view.hasOk) return <Text dimColor>No {OK_FOLDER}/ folder in this project. Run /ok-init.</Text>
  if (!view.isFound) return <Text dimColor>No stages file at {OK_FOLDER}/{STAGES_FILE}</Text>
  const { plan } = view
  if (plan.stages.length === 0) return <Text dimColor>No stages in {view.path}</Text>

  const shown = plan.stages.flatMap((stage, index) => (isHiding && stageStateOf(stage) === 'done' ? [] : [{ stage, index }]))
  return (
    <Box flexDirection="column">
      {shown.map(({ stage, index }, place) => stageOf($, ui, surface, stage, index, place < shown.length - 1, folded, list, isHiding))}
    </Box>
  )
}

function stageOf(
  $: EngineInterface,
  ui: ElementTable,
  surface: RenderSurface,
  stage: Stage,
  index: number,
  hasNext: boolean,
  folded: Record<string, boolean>,
  list: readonly Worker[],
  isHiding: boolean,
) {
  const { Box, Text, Button } = ui
  const isTerminal = surface === 'terminal'
  const wrap = isTerminal ? 'truncate-end' : 'wrap'
  const state = stageStateOf(stage)
  const key = stageKeyOf(stage, index)
  const isOpen = isStageOpen(stage, index, folded)
  const tasks = stage.tasks
    .filter(task => !isHiding || task.mark !== 'done')
    .map(task => ({ task, worker: workerFor(task.link, list) }))
  const hasBox = isOpen && stage.notes.length + tasks.length > 0
  const isOpenByDefault = state !== 'done'
  const done = stage.tasks.filter(task => task.mark === 'done').length
  const word = STATE_WORD[state]
  const boxRows = 2 + stage.notes.length + tasks.reduce((sum, { worker }) => sum + 1 + terminalRowsUnder(worker), 0)
  const gapRows = hasNext ? STAGE_GAP : 0
  const rows = 1 + (hasBox ? boxRows : 0) + gapRows
  const { id, name } = stageIdOf(stage.name === '' ? NO_NAME : stage.name)

  const rail = isTerminal ? (
    <Box width={RAIL_COLUMNS} minWidth={RAIL_COLUMNS} flexShrink={0} flexDirection="column">
      <Text color={MARK_COLOR[state] ?? QUIET}>{NODE[state]}</Text>
      {hasNext && Array.from({ length: rows - 1 }, () => <Text color={DIVIDER}>│</Text>)}
    </Box>
  ) : (
    <Box width={RAIL_COLUMNS} minWidth={RAIL_COLUMNS} flexShrink={0} flexDirection="column" alignItems="center">
      <Text color={MARK_COLOR[state] ?? QUIET} wrap="clip">{NODE[state]}</Text>
      {hasNext && <Box flexGrow={1} width={LINE_COLUMNS} backgroundColor={DIVIDER} />}
    </Box>
  )

  const header = (
    <Box flexDirection="row" flexWrap="nowrap" columnGap={1}>
      <Box flexDirection="row" flexWrap={isTerminal ? 'nowrap' : 'wrap'} flexGrow={1} flexShrink={1} minWidth={0} columnGap={1}>
        <Box flexShrink={1} minWidth={0}>
          <Text wrap={wrap}>
            {id !== '' && <Text color={MARK_COLOR[state] ?? QUIET}>{`${id} `}</Text>}
            <Text>{name}</Text>
            <Text dimColor>{` ${done}/${stage.tasks.length}`}</Text>
          </Text>
        </Box>
        {word !== '' && (
          <Box flexShrink={0}>
            <Text color={MARK_COLOR[state]}>{word}</Text>
          </Box>
        )}
      </Box>
      <Box flexShrink={0}>
        <Button
          key={`stage:${key}`}
          label={isOpen ? '▾' : '▸'}
          plain
          dimColor
          onPress={() => update($, folds, all => ({ ...all, [key]: !(all[key] ?? isOpenByDefault) }))}
        />
      </Box>
    </Box>
  )

  const box = hasBox && (
    <Box flexDirection="column" borderStyle="single" borderColor={DIVIDER} paddingX={1}>
      {stage.notes.map(note => (
        <Text dimColor wrap={wrap}>{note}</Text>
      ))}
      {tasks.map(({ task, worker }) => (
        <Box flexDirection="row" flexWrap="nowrap">
          <Box width={MARK_COLUMNS} minWidth={MARK_COLUMNS} flexShrink={0}>
            <Text color={MARK_COLOR[task.mark] ?? QUIET} wrap="clip">{TASK_MARK[task.mark]}</Text>
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
            {taskTextOf(ui, task, wrap)}
            {worker && hasCard(worker) && cardOf(ui, surface, worker, { wrap, iconColumns: undefined })}
            {worker && !hasCard(worker) && (
              <Text color={worker.state === 'working' ? undefined : BAR_COLOR[worker.state]} wrap={wrap}>
                {workerLineOf({ ...worker, icon: iconOf(worker, surface) }, DEFAULT_ICON)}
              </Text>
            )}
            {worker && !hasCard(worker) && worker.slow !== '' && (
              <Text color={ORANGE} wrap={wrap}>{worker.slow}</Text>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  )

  return (
    <Box flexDirection="row" flexWrap="nowrap" alignItems="stretch">
      {rail}
      <Box
        flexDirection="column"
        flexGrow={1}
        flexShrink={1}
        minWidth={0}
        paddingBottom={hasNext ? gapRows : undefined}
      >
        {header}
        {box}
      </Box>
    </Box>
  )
}

function modelLine(ui: ElementTable, model: ReturnType<typeof modelOf>, wrap: CardLook['wrap']) {
  const { Text } = ui
  if (!model.color || !model.suffix) return <Text color={model.color ?? QUIET} wrap={wrap}>{model.name + model.suffix}</Text>
  return (
    <Text color={QUIET} wrap={wrap}>
      <Text color={model.color}>{model.name}</Text>
      {model.suffix}
    </Text>
  )
}

function countsOf(ui: ElementTable, list: readonly Worker[], columns: number) {
  const { Text } = ui
  const done = list.filter(worker => worker.state === 'done').length
  const blocked = list.filter(worker => worker.state === 'blocked').length
  const running = list.length - done - blocked
  const gap = columns >= 46 ? '  ' : ' '
  const space = columns >= 42 ? ' ' : ''
  const total = columns < 39 ? String(list.length) : `${gap}${list.length} ${list.length === 1 ? 'agent' : 'agents'}`
  return (
    <Text mono wrap="clip">
      {total}{gap}
      <Text color={BAR_COLOR.working}>●</Text>{`${space}${running}${columns < 31 ? 'r' : ' run'}${gap}`}
      <Text color={BAR_COLOR.done}>●</Text>{`${space}${done}${columns < 31 ? 'd' : ' done'}${gap}`}
      <Text color={BAR_COLOR.blocked}>●</Text>{`${space}${blocked}${columns < 31 ? 'b' : ' blocked'}`}
    </Text>
  )
}

function branchOf(
  $: EngineInterface,
  ui: ElementTable,
  surface: RenderSurface,
  row: ChartRow,
  modelWidth: number,
  cells: ChartCells,
  opened: Record<string, boolean>,
) {
  const { Box, Text, Button } = ui
  const { worker, wire, model } = row
  const key = `worker:${worker.name}`
  const blocked = worker.state === 'blocked'
  const toggle = () => update($, openWorkers, all => ({ ...all, [key]: !all[key] }))
  const effortColor = EFFORT_COLOR[model.letter] ?? QUIET
  const line = surface === 'terminal' ? (
    <Box mono height={1}>
      <Button key={key} plain onPress={toggle}>
        <Text mono wrap="clip">
          <Text color={QUIET}>{wire}</Text>
          {field(iconOf(worker, surface), 2)}{' '}
          <Text dimColor={worker.state === 'done'}>{row.title}</Text>{' '}
          {modelWidth > 0 && <Text color={model.color ?? QUIET}>{row.modelName}</Text>}
          {modelWidth > 0 && <Text color={effortColor}>{row.effort} </Text>}
          <Text color={BAR_COLOR[worker.state]}>{row.filled}</Text>
          <Text color={DIVIDER}>{row.empty}</Text>{' '}
          <Text color={blocked ? BAR_COLOR.blocked : QUIET}>{row.steps}</Text>
          {row.now !== '' && <Text dimColor>{`  ${row.now}`}</Text>}
        </Text>
      </Button>
    </Box>
  ) : (
    <Box height={1} flexDirection="row" flexWrap="nowrap" alignItems="center" columnGap={1}>
      <Box mono flexDirection="row" flexShrink={0}>
        {[...row.rails.map(active => (active ? '│ ' : '  ')), row.hasNext ? '├─' : '└─'].map(part => (
          <Box width={RAIL_COLUMNS} flexShrink={0}>
            <Text color={QUIET} wrap="clip">{part}</Text>
          </Box>
        ))}
      </Box>
      <Box flexShrink={0}>
        <Button key={key} label={opened[key] ? '▾' : '▸'} plain dimColor onPress={toggle} />
      </Box>
      <Box width={ICON_CELLS} flexShrink={0}>
        <Text wrap="clip">{iconOf(worker, surface)}</Text>
      </Box>
      <Box flexGrow={1} flexShrink={1} minWidth={0}>
        <Text dimColor={worker.state === 'done'} wrap="truncate-end">{row.fullTitle}</Text>
      </Box>
      {cells.model > 0 && (
        <Box width={cells.model} flexShrink={0}>
          <Text color={model.color ?? QUIET} wrap="truncate-end">{model.name}</Text>
        </Box>
      )}
      {cells.letter > 0 && (
        <Box width={cells.letter} flexShrink={0}>
          <Text color={effortColor} wrap="clip">{model.letter}</Text>
        </Box>
      )}
      <Box width={cells.bar} height={BAR_ROWS} flexShrink={0} flexDirection="row" backgroundColor={DIVIDER}>
        <Box width={cells.bar * row.fraction} height={BAR_ROWS} backgroundColor={BAR_COLOR[worker.state]} />
      </Box>
      <Box width={cells.steps} flexShrink={0}>
        <Text tabular color={blocked ? BAR_COLOR.blocked : QUIET} wrap="clip">{row.fullSteps}</Text>
      </Box>
      {cells.now > 0 && (
        <Box width={cells.now} flexShrink={0}>
          <Text dimColor wrap="truncate-end">{row.fullNow}</Text>
        </Box>
      )}
    </Box>
  )
  return (
    <Box flexDirection="column">
      {row.overflow && (
        <Box marginLeft={wire.length - 2}>
          <Text color={QUIET} wrap="truncate-end">{`⋮ ${row.depth - 1}  ${titleOf(row.parent!.title)}`}</Text>
        </Box>
      )}
      {line}
      {opened[key] && (
        <Box flexDirection="row" flexWrap="nowrap">
          <Box mono width={wire.length + 2} flexDirection="row" flexShrink={0}>
            {[...row.rails, row.hasNext, row.hasChildren].map(active => (
              <Box width={2} flexDirection="column">
                {active && (surface === 'terminal' ? (
                  Array.from({ length: cardRows(worker, model.name) }, () => <Text color={QUIET}>│</Text>)
                ) : (
                  <Box flexGrow={1} width={LINE_COLUMNS} backgroundColor={QUIET} />
                ))}
              </Box>
            ))}
          </Box>
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            {cardOf(ui, surface, worker, { ...WORKERS_LOOK, model }, worker.name)}
          </Box>
        </Box>
      )}
    </Box>
  )
}

function cardOf(ui: ElementTable, surface: RenderSurface, worker: Worker, look: CardLook, key?: string) {
  const { Box, Text, Progress } = ui
  return (
    <Box key={key} flexDirection="row" flexWrap="nowrap" columnGap={look.iconColumns === undefined ? 1 : undefined}>
      <Box width={look.iconColumns} minWidth={look.iconColumns} flexShrink={0}>
        <Text wrap="clip">{iconOf(worker, surface)}</Text>
      </Box>
      <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0}>
        <Text bold wrap={look.wrap}>{worker.title}</Text>
        {look.model && look.model.name !== '' && modelLine(ui, look.model, look.wrap)}
        {!look.model && worker.model !== '' && (
          <Text color="inactive" wrap={look.wrap}>{worker.model}</Text>
        )}
        {worker.total > 0 && (
          <Progress
            label="Steps"
            value={worker.done}
            max={worker.total}
            valueText={`${worker.done}/${worker.total}`}
            color={BAR_COLOR[worker.state]}
          />
        )}
        {worker.state === 'stale' ? (
          <Text wrap={look.wrap}>
            <Text color={ORANGE}>stale {worker.idleMinutes}m</Text>
            {worker.now === '' ? '' : ` · ${worker.now}`}
          </Text>
        ) : (
          <Text color={worker.state === 'working' ? undefined : BAR_COLOR[worker.state]} wrap={look.wrap}>
            {worker.now === '' ? worker.state : worker.now}
          </Text>
        )}
        {worker.slow !== '' && (
          <Text color={ORANGE} wrap={look.wrap}>{worker.slow}</Text>
        )}
      </Box>
    </Box>
  )
}

function hasCard(worker: Worker): boolean {
  return worker.state !== 'done'
}

function terminalRowsUnder(worker: Worker | undefined): number {
  if (!worker) return 0
  return hasCard(worker) ? cardRows(worker, worker.model) : 1 + Number(worker.slow !== '')
}

function cardRows(worker: Worker, name: string): number {
  const slow = worker.slow === '' ? 0 : 1
  const model = name === '' ? 0 : 1
  const steps = worker.total > 0 ? TERMINAL_PROGRESS_ROWS : 0
  return 1 + model + steps + 1 + slow
}

function taskTextOf(ui: ElementTable, task: Task, wrap: CardLook['wrap']) {
  const { Text } = ui
  if (task.mark !== 'user') return <Text color={QUIET} wrap={wrap}>{task.text}</Text>
  const { id, name } = taskIdOf(task.text)
  if (id === '') return <Text bold wrap={wrap}>{task.text}</Text>
  return (
    <Text wrap={wrap}>
      {`${id} `}
      <Text bold>{name}</Text>
    </Text>
  )
}

async function readCached($: EngineInterface, path: string, mtimeMs: number, size: number) {
  const held = cache.get(path)
  if (held && held.mtimeMs === mtimeMs && held.size === size) return held.text
  const text = await $.fs.read(path).catch(() => undefined)
  if (typeof text !== 'string') return undefined
  cache.set(path, { mtimeMs, size, text })
  return text
}

function iconOf(worker: Worker, surface: RenderSurface): string {
  const icon = worker.icon === '' ? DEFAULT_ICON : worker.icon
  return surface === 'terminal' ? terminalIcon(icon) : icon
}

async function loadAlign($: EngineInterface) {
  const stored = asAlign(await $.store.get(ALIGN_KEY))
  await update($, alignment, () => stored)
}

async function flipAlign($: EngineInterface) {
  const next = await update($, alignment, flip)
  await $.store.set(ALIGN_KEY, next)
}

async function loadTab($: EngineInterface) {
  const stored = asTab(await $.store.get(TAB_KEY))
  await update($, shownTab, () => stored)
}

async function setTab($: EngineInterface, tab: Tab) {
  await update($, shownTab, () => tab)
  await $.store.set(TAB_KEY, tab)
}

async function loadHides($: EngineInterface) {
  const stages = (await $.store.get(HIDE_STAGES_KEY)) !== false
  const cards = (await $.store.get(HIDE_WORKERS_KEY)) !== false
  await update($, hideStages, () => stages)
  await update($, hideWorkers, () => cards)
}

async function flipHide($: EngineInterface, tab: Tab) {
  if (tab === 'stages') {
    await $.store.set(HIDE_STAGES_KEY, await update($, hideStages, isOn => !isOn))
    return
  }
  await $.store.set(HIDE_WORKERS_KEY, await update($, hideWorkers, isOn => !isOn))
}

async function placesNow($: EngineInterface) {
  const root = await $.session.root()
  const hasOk = await $.fs.exists(okPathOf(root)).catch(() => false)
  return { root, hasOk, folder: folderOf(root) }
}

async function wake($: EngineInterface): Promise<boolean> {
  const hasOk = await placesNow($).then(
    places => places.hasOk,
    () => false,
  )
  if (!hasOk || ticker !== undefined) return hasOk
  ticker = $.clock.every(POLL_MS, () => void poll($).catch(() => undefined))
  void poll($).catch(() => undefined)
  void $.ui.open({ id: PANE, title: TITLE })
  return true
}

async function boardNow($: EngineInterface): Promise<Board> {
  const view = await read($, board)
  if (view.path !== '') return view
  const { root, hasOk } = await placesNow($)
  return hasOk ? view : { ...view, path: okPathOf(root, STAGES_FILE) }
}

async function freePath($: EngineInterface, description: string, id: string) {
  const { folder } = await placesNow($)
  const stamp = id === '' ? String(await $.clock.now()) : id
  for (let tries = 0; ; tries += 1) {
    const path = joinPath(folder, fileNameOf(description, tries === 0 ? stamp : `${stamp}${tries}`))
    if (!(await $.fs.exists(path))) return path
  }
}

async function reportPath($: EngineInterface, description: string) {
  const { root, hasOk } = await placesNow($)
  if (!hasOk) return undefined
  for (let tries = 0; ; tries += 1) {
    const path = okPathOf(root, REPORTS_FOLDER, reportNameOf(description, tries))
    if (!(await $.fs.exists(path))) return path
  }
}

async function afterSpawn(
  $: EngineInterface,
  path: string,
  started: { agentId?: string; model?: string; deny?: string },
  guess: string,
  effort: string | undefined,
) {
  const text = await $.fs.read(path)
  if (typeof text !== 'string') return
  if (started.deny !== undefined) {
    await $.fs.write(path, withNow(text, 'Blocked: not started'))
    return
  }
  const model = readableModel(started.model, effort)
  const agentId = started.agentId
  const withBoth = agentId === undefined ? text : withAgent(text, agentId)
  const next = model !== '' && model !== guess ? withModel(withBoth, model) : withBoth
  if (next !== text) await $.fs.write(path, next)
  if (agentId !== undefined) await update($, spawns, all => ({ ...all, [agentId]: path }))
}

async function fileOfAgent($: EngineInterface, agentId: string) {
  const known = (await read($, spawns))[agentId]
  if (known !== undefined) return known
  const { folder } = await placesNow($)
  const entries = await $.fs.list(folder).catch(() => [])
  for (const entry of entries) {
    if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.md')) continue
    const path = joinPath(folder, entry.name)
    const text = await $.fs.read(path).catch(() => undefined)
    if (typeof text === 'string' && agentOf(text) === agentId) return path
  }
  return undefined
}

async function markResumed($: EngineInterface, agentId: string) {
  const path = await fileOfAgent($, agentId)
  if (path === undefined) return
  const text = await $.fs.read(path)
  if (typeof text === 'string') await $.fs.write(path, withNow(text, RESUMED))
}

async function countResume($: EngineInterface, agentId: string) {
  await update($, resumes, all => ({ ...all, [agentId]: (all[agentId] ?? 0) + 1 }))
}

async function markEnd($: EngineInterface, agentId: string, e: TurnCompleteInput) {
  const path = await fileOfAgent($, agentId)
  if (path === undefined) return
  const text = await $.fs.read(path)
  if (typeof text !== 'string') return
  const now = endNow(text, e.reason)
  const ended = now === undefined ? text : withNow(text, now)
  if (ended !== text) await $.fs.write(path, ended)
  await writeStats($, agentId, ended, e)
}

async function writeStats($: EngineInterface, agentId: string, text: string, e: TurnCompleteInput) {
  const calls = toolCalls.get(agentId)
  const { root, hasOk } = await placesNow($)
  if (!hasOk) return
  const line = statsLineOf({
    text,
    agentId,
    endMs: await $.clock.now(),
    durationMs: e.durationMs,
    reason: e.reason,
    resumes: (await read($, resumes))[agentId] ?? 0,
    usage: e.usage,
    toolCalls: calls,
  })
  await appendStats($, okPathOf(root, STATS_FILE), line)
}

function appendStats($: EngineInterface, path: string, line: StatsLine) {
  const appended = appending.then(async () => {
    const isThere = await $.fs.exists(path)
    const old = isThere ? await $.fs.read(path) : ''
    if (typeof old !== 'string') return
    await $.fs.write(path, withLine(old, line))
  })
  appending = appended.catch(() => undefined)
  return appended
}
