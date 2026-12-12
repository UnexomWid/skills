export type WorkerState = 'working' | 'done' | 'blocked' | 'stale'

export type Align = 'top' | 'bottom'

export type Tab = 'workers' | 'stages'

export type ModelRule = [string, string, string]

export type RequestModel = { model: string; effort: string }

export type Roster = { list: Worker[]; session: RequestModel; rules: ModelRule[] }

export type Worker = {
  name: string
  agent: string
  parent: string
  request?: RequestModel
  title: string
  done: number
  total: number
  icon: string
  model: string
  now: string
  slow: string
  state: WorkerState
  changedMs: number
  idleMinutes: number
}

export type Mark = 'done' | 'working' | 'next' | 'blocked' | 'user' | 'later'

export type Task = { text: string; mark: Mark; link: string }

export type Stage = { name: string; notes: string[]; tasks: Task[] }

export type Plan = { title: string; stages: Stage[] }

export type Board = { path: string; hasOk: boolean; isFound: boolean; plan: Plan }

declare module 'claude-code' {
  interface PluginState {
    okay: {
      workers: Shaped<Roster>
      align: Align
      spawns: Record<string, string>
      resumes: Record<string, number>
      board: Shaped<Board>
      folds: Record<string, boolean>
      openWorkers: Record<string, boolean>
      tab: Tab
      hideStages: boolean
      hideWorkers: boolean
    }
  }
}
