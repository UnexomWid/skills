import type { On, RenderElement } from 'claude-code'

export const ROOT = '/repo'
export const SCRATCH = '/scratch'
export const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
export const MINUTE = 60 * 1000

export const OK = `${ROOT}/.ok`
export const OK_PROGRESS = `${OK}/progress`

export const PANE = {
  plugin: 'okay',
  component: 'Pane',
  requestId: 'workers',
  props: {
    title: 'Okay',
    isFocused: false,
    bodyColumns: 40,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 60 },
    view: {},
  },
} as const

export type File = { text: string; mtimeMs: number }

export type Disk = {
  files: Map<string, File>
  folder: string
  isMissing: boolean
  store: Record<string, unknown>
  env: Record<string, string>
  now: number
  reads: string[]
  titles: string[]
  commands: string[]
  root: string
  elsewhere: Map<string, File>
  dirs: Set<string>
  prompts: Map<string, string>
  submitted: { text: string; asUser: boolean }[]
  startedAt: number
  contextTokens?: number
  writes: string[]
  looks: string[]
}

export type Card = { name: string; lines: string[]; colors: Record<string, string | undefined>; bar: string | undefined }

export type Node = { type?: string; props?: Record<string, unknown>; children?: readonly unknown[] }

export const OFF_CHOICES = { tab: 'workers', hideStages: false, hideWorkers: false, align: 'bottom' }

export function freshDiskOf(files: Record<string, File>, store: Record<string, unknown> = {}): Disk {
  return { ...diskOf(files), store }
}

export function diskOf(files: Record<string, File>, store: Record<string, unknown> = OFF_CHOICES): Disk {
  return {
    files: new Map(Object.entries(files)),
    folder: OK_PROGRESS,
    isMissing: false,
    store: { ...OFF_CHOICES, ...store },
    env: {},
    now: 0,
    reads: [],
    titles: [],
    commands: [],
    root: ROOT,
    elsewhere: new Map(),
    dirs: new Set([OK]),
    prompts: new Map(),
    submitted: [],
    startedAt: 0,
    writes: [],
    looks: [],
  }
}

export function withOk(disk: Disk): Disk {
  disk.dirs.add(OK)
  disk.folder = OK_PROGRESS
  return disk
}

export function withoutOk(disk: Disk): Disk {
  disk.dirs.delete(OK)
  return disk
}

function promptIn(disk: Disk, path: string): string | undefined {
  const found = /\/prompts\/([^/]+)$/.exec(slashed(path))
  return found ? disk.prompts.get(found[1] ?? '') : undefined
}

function isInDirs(disk: Disk, path: string): boolean {
  const plain = plainPath(path)
  return [...disk.dirs].some(dir => plain.startsWith(`${dir}/`))
}

function nameIn(disk: Disk, path: string): string | undefined {
  const plain = slashed(path)
  if (plainPath(plain) === `${OK}/stages.md`) return 'stages.md'
  const cut = plain.lastIndexOf('/')
  return plain.slice(0, cut).endsWith(disk.folder) ? plain.slice(cut + 1) : undefined
}

export function fakeEngine(on: On, disk: Disk) {
  on('session.root', () => ({ value: disk.root }))
  on('session.info', () => ({ value: { transcriptPath: '', scratchpadDir: SCRATCH } }))
  on('env.get', (_, e) => ({ value: disk.env[e.name] }))
  on('command.register', (_, e) => {
    disk.commands.push(e.name)
    return { value: { command: e.name } }
  })
  on('ui.open', (_, e) => {
    disk.titles.push(e.title ?? '')
    return { value: { isPlaced: true } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('store.get', (_, e) => ({ value: disk.store[e.key] }))
  on('store.set', (_, e) => {
    disk.store[e.key] = e.value
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    disk.looks.push(plainPath(e.path))
    const isFolder = slashed(e.path).endsWith(disk.folder)
    if (disk.isMissing || !isFolder) throw new Error(`fs.list ${e.path} failed: ENOENT`)
    return {
      value: [...disk.files]
        .filter(([name]) => name !== 'stages.md')
        .map(([name, file]) => ({
          name,
          kind: 'file' as const,
          size: file.text.length,
          mtimeMs: file.mtimeMs,
          isLink: false,
        })),
    }
  })
  on('session.usage', () => ({ value: { startedAt: disk.startedAt, context: { window: 200000, tokens: disk.contextTokens }, rateLimits: [] } }))
  on('prompt.submit', (_, e) => {
    disk.submitted.push({ text: e.text, asUser: e.origin.kind === 'plugin' && e.origin.asUser === true })
    return { text: e.text }
  })
  const fileAt = (path: string) => {
    const prompt = promptIn(disk, path)
    if (prompt !== undefined) return { text: prompt, mtimeMs: 0 }
    const name = nameIn(disk, path)
    if (name !== undefined) return disk.isMissing ? undefined : disk.files.get(name)
    return disk.elsewhere.get(plainPath(path))
  }
  on('fs.read', (_, e) => {
    const name = nameIn(disk, e.path)
    const file = fileAt(e.path)
    disk.reads.push(name ?? slashed(e.path))
    if (!file) throw new Error(`fs.read ${e.path} failed: ENOENT`)
    return { value: file.text }
  })
  on('fs.exists', (_, e) => ({ value: fileAt(e.path) !== undefined || disk.dirs.has(plainPath(e.path)) }))
  on('fs.stat', (_, e) => {
    disk.looks.push(plainPath(e.path))
    const file = fileAt(e.path)
    if (!file) throw new Error(`fs.stat ${e.path} failed: ENOENT`)
    return { value: { kind: 'file' as const, size: file.text.length, mtimeMs: file.mtimeMs, isLink: false } }
  })
  on('fs.write', (_, e) => {
    disk.writes.push(plainPath(e.path))
    const name = nameIn(disk, e.path)
    if (name === undefined && isInDirs(disk, e.path)) {
      disk.elsewhere.set(plainPath(e.path), { text: e.text, mtimeMs: disk.now })
      return { value: undefined }
    }
    if (name === undefined) throw new Error(`fs.write ${e.path} failed: outside the test folder`)
    disk.files.set(name, { text: e.text, mtimeMs: disk.now })
    return { value: undefined }
  })
}

export function plainPath(path: string) {
  return slashed(path).replace(/^[A-Za-z]:/, '')
}

export function slashed(path: string) {
  return path.replace(/\\/g, '/')
}

export function asNode(value: unknown): Node | undefined {
  return typeof value === 'object' && value !== null ? (value as Node) : undefined
}

export function textOf(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  return (asNode(value)?.children ?? []).map(textOf).join('')
}

function firstColor(node: Node): string | undefined {
  const own = node.props?.color
  if (typeof own === 'string') return own
  for (const child of node.children ?? []) {
    const inner = asNode(child)
    if (inner?.type === 'Text') return firstColor(inner)
  }
  return undefined
}

export function readCard(name: string, node: Node): Card {
  const card: Card = { name, lines: [], colors: {}, bar: undefined }
  const visit = (value: unknown) => {
    const child = asNode(value)
    if (!child) return
    if (child.type === 'Text') {
      const line = textOf(child)
      card.lines.push(line)
      card.colors[line] = firstColor(child)
      return
    }
    if (child.type === 'Progress') {
      card.lines.push(`${String(child.props?.label)} ${String(child.props?.valueText)}`)
      card.bar = child.props?.color as string | undefined
      return
    }
    const fill = child.props?.backgroundColor
    if (child.type === 'Box' && typeof fill === 'string' && fill !== 'userMessageBackground') {
      card.bar = fill
    }
    for (const inner of child.children ?? []) visit(inner)
  }
  for (const child of node.children ?? []) visit(child)
  return card
}

function workerButtonsOf(value: unknown): Node[] {
  const node = asNode(value)
  if (!node) return []
  if (node.type === 'Button' && String(node.props?.key).startsWith('worker:')) return [node]
  return (node.children ?? []).flatMap(workerButtonsOf)
}

export function rowsOf(value: unknown): Node[] {
  const node = asNode(value)
  if (!node) return []
  if (node.type === 'Box' && node.props?.height === 1 && workerButtonsOf(node).length === 1) return [node]
  return (node.children ?? []).flatMap(rowsOf)
}

export function rowButtonOf(row: Node): Node | undefined {
  return workerButtonsOf(row)[0]
}

export function lineText(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  const node = asNode(value)
  if (!node) return ''
  if (node.type === 'Button' && (node.children ?? []).length === 0) return String(node.props?.label ?? '')
  return (node.children ?? []).map(lineText).join('')
}

export function workerNames(tree: RenderElement): string[] {
  return rowsOf(tree).map(row => String(rowButtonOf(row)?.props?.key).slice('worker:'.length))
}

export async function openCards(ui: { drawn(): Promise<RenderElement>; press(query: { key: string }): Promise<unknown> }) {
  const tree = await ui.drawn()
  const opened = cardsOf(tree).map(card => card.name)
  for (const name of workerNames(tree)) {
    if (!opened.includes(name)) await ui.press({ key: `worker:${name}` })
  }
}

export function cardsOf(tree: RenderElement): Card[] {
  const cards: Card[] = []
  const visit = (value: unknown) => {
    const node = asNode(value)
    if (!node) return
    const key = node.props?.key
    if (node.type === 'Box' && typeof key === 'string') {
      cards.push(readCard(key, node))
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  return cards
}

export type TaskView = { line: string; markColor: unknown; under: string[]; underColors: unknown[]; texts: Node[]; card: Card | undefined }

export type StageView = {
  row: Node
  rail: Node
  body: Node
  node: string
  nodeColor: unknown
  title: string
  word: string
  wordColor: unknown
  toggle: Node | undefined
  box: Node | undefined
  notes: string[]
  tasks: TaskView[]
}

const childrenOf = (node: Node | undefined): Node[] =>
  (node?.children ?? []).map(asNode).filter((child): child is Node => child !== undefined)

function colorOf(node: Node | undefined): unknown {
  return node?.props?.color ?? childrenOf(node).find(child => child.type === 'Text')?.props?.color
}

function isRail(node: Node | undefined): boolean {
  return node?.type === 'Box' && node.props?.width === 2 && node.props?.flexDirection === 'column'
}

function stageViewOf(row: Node): StageView {
  const [rail, body] = childrenOf(row) as [Node, Node]
  const [header, box] = childrenOf(body)
  const [names, toggleBox] = childrenOf(header)
  const [nameBox, wordBox] = childrenOf(names)
  const railText = childrenOf(rail)[0]
  const boxed = box?.type === 'Box' ? box : undefined
  const parts = childrenOf(boxed)
  return {
    row,
    rail,
    body,
    node: [...textOf(railText)][0] ?? '',
    nodeColor: colorOf(railText),
    title: textOf(nameBox),
    word: textOf(wordBox),
    wordColor: colorOf(childrenOf(wordBox)[0]),
    toggle: childrenOf(toggleBox)[0],
    box: boxed,
    notes: parts.filter(part => part.type === 'Text').map(textOf),
    tasks: parts
      .filter(part => part.type === 'Box')
      .map(part => {
        const [markBox, column] = childrenOf(part)
        const texts = childrenOf(column)
        const mark = childrenOf(markBox)[0]
        const cardBox = texts.slice(1).find(child => child.type === 'Box')
        const card = cardBox ? readCard('', cardBox) : undefined
        const [icon, title, ...rest] = card?.lines ?? []
        return {
          line: `${textOf(mark)} ${textOf(texts[0])}`,
          markColor: mark?.props?.color,
          under: card ? [`${icon} ${title}`, ...rest] : texts.slice(1).map(textOf),
          underColors: card ? [] : texts.slice(1).map(text => text.props?.color),
          texts,
          card,
        }
      }),
  }
}

export function stagesOf(tree: RenderElement): StageView[] {
  const stages: StageView[] = []
  const visit = (value: unknown) => {
    const node = asNode(value)
    if (!node) return
    if (node.type === 'Box' && node.props?.flexDirection === 'row' && isRail(childrenOf(node)[0])) {
      stages.push(stageViewOf(node))
      return
    }
    for (const child of node.children ?? []) visit(child)
  }
  visit(tree)
  return stages
}

export function outlineOf(stages: StageView[]): string[] {
  return stages.flatMap(stage => [
    `${stage.node} ${stage.title}${stage.word === '' ? '' : ` | ${stage.word}`} ${textOf(stage.toggle) || String(stage.toggle?.props?.label ?? '')}`,
    ...stage.notes.map(note => `  ${note}`),
    ...stage.tasks.flatMap(task => [`  ${task.line}`, ...task.under.map(line => `    ${line}`)]),
  ])
}
