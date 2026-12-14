<p align="center">
  <img src="img/0.png" alt="okay">
</p>

# Okay

A mod for okay-ish orchestration in Claude Code. One model orchestrates and keeps track of everything.

# Why Okay

It's nice when things are okay.

- Auto-monitors subagents: sees what takes the longest, proactively optimizes tools and flows continuously to **save time** and **tokens**
- Live **status**: subagent progress, what is being done, what needs to be done, what needs your input
- Clear text: speaks to you in **ASD-STE100 ELI5**
- Decent token savings: sometimes uses a light worker for simple tasks, yep that's about it
- More models if you want: hands tasks to other providers (Codex, Antigravity, ...) through their CLI

# Quickstart

Place this entire dir in `~/.claude/skills/okay`.

```
/ok-init i have this project idea, see MySpec.md, and follow coding standards in CodingStandards.md
```

Answer its questions.

Clear the session.

```
/ok-continue
```

Enjoy. You can see the okay UI with:

```
/ok-stages
```

Clear the session once in a while (like between stages, or at the end of the day).

Resume with `/ok-continue` any time you change sessions.

## Where the plugin acts

Okay acts only in a project with a `.ok/` folder at its root. In any other project it does nothing.

## The commands

| Command | What it does |
| :--- | :--- |
| `/ok-init <idea, text or doc paths>` | Sets up Okay in this project. Claude reads what you passed and the project, asks you 3 to 5 questions and 2 about the workers (the hard and the light worker, and outside models), writes `.ok/`, adds one line to `CLAUDE.md`, plans the first stages, and waits for your go. |
| `/ok-continue [words]` | Starts a session. Claude reads `.ok/RULES.md`, `.ok/HANDOFF.md`, `.ok/journal.md`, `.ok/stages.md` and the host file `.ok/hosts/claude.md` and continues from the handoff and the journal. |
| `/ok-rules` | Replaces `.ok/RULES.md`, the host files in `.ok/hosts/` and the Okay tools in `.ok/tools/` with this version of the plugin, adds what the new rules need and the project lacks (the journal, the folders, the brief templates, the report section of WORKER.md, the provider JSON of the host, the "Workers" section of the handoff), and says in a few lines what changed. It does not rewrite `.ok/HANDOFF.md`, and it never overwrites a file in `.ok/providers/`. |
| `/ok-stages` | Opens the pane on the Stages tab. The stages file is always `.ok/stages.md`. Words after the command change nothing, and the answer says so. |
| `/ok-workers` | Opens the pane on the Workers tab. |

`/ok-init`, `/ok-continue` and `/ok-rules` hand a prompt to Claude: the plugin reads `prompts/<command>.md`, fills in your words and the plugin folder, and submits it as your message just after the command ends. Edit those files to change what the commands do.

## A new project

1. Open Claude Code at the project root. The project can be empty.
2. Type `/ok-init` with your idea, or with the paths of your docs: `/ok-init docs/vision.md docs/features.md`.
3. Answer the questions. Claude writes the setup and the first stages. It starts no work.
4. Clear the session (`/clear`), then type `/ok-continue`. Claude names the first stage and starts when you say go.

An older setup (for example an `Agents/` folder with a handoff) moves into `.ok/` the same way: `/ok-init` keeps its project rules and state, and lists what it moved and what it dropped.

## A new session

Type `/ok-continue`. Add words to say more, for example `/ok-continue start T2.1`. The handoff is the memory between sessions, so a cleared session loses nothing.

## Workers and providers

A worker is always a provider, a model and an effort. The rules name no model. They say "hard worker" (the default: important work, vague tasks, design, review) and "light worker" (tightly scoped work that someone can check). HANDOFF.md "Workers" names both for each host. `/ok-init` guesses them and asks you. On Claude the defaults are Opus at high and Sonnet at medium.

- `.ok/providers/<name>.json`: 1 file per provider. It says what the provider is good at, its models and their efforts, and the script that starts its CLI. The orchestrator writes these files.
- Own models as subagents, other providers as a CLI run. The main session starts a worker of its own host with its own worker tool (a subagent). It starts a worker of any other provider with the runner `python .ok/tools/run_provider.py run ...` (a CLI run).
- The runner gives a CLI run a card in the pane, a time limit, and 1 line in `.ok/stats_outside.jsonl` when it ends. `run_provider.py check` asks each provider for 1 short answer.
- `.ok/hosts/<host>.md`: how the main session starts, resumes and asks on that host (`claude.md`).
- A new project starts with no outside provider. When you add one, the project text goes to that company.

`docs/providers.md` gives the JSON format, the runner and the way to add a provider.

## The `.ok` folder

| Path | Holds | Owner | Git |
| :--- | :--- | :--- | :--- |
| `.ok/RULES.md` | The generic way of work, the same text in every project. Its first line names the version. | the plugin | tracked |
| `.ok/HANDOFF.md` | This project only: what it is, where things are, project rules, tools, the current state. | the orchestrator | tracked |
| `.ok/WORKER.md` | What every worker reads first. | the orchestrator | tracked |
| `.ok/stages.md` | The plan. The Stages tab shows it. | the orchestrator | tracked |
| `.ok/models.json` | Optional model names and colors for the Workers chart. | the project | tracked |
| `.ok/journal.md` | One line per task start, end or block since the handoff was last written. `mark.py` writes it. | the orchestrator | tracked |
| `.ok/briefs/` | Brief templates, one per kind of task. The plugin ships review, design, build and research. | the orchestrator | tracked |
| `.ok/tools/` | Scripts that agents call. `agent_stats.py`, `mark.py` and `run_provider.py` come from the plugin. | both | tracked |
| `.ok/hosts/` | 1 host file per host: how to start, resume and ask there. | the plugin | tracked |
| `.ok/providers/` | 1 JSON per provider, and the scripts that start their CLI. | the orchestrator | tracked |
| `.ok/progress/` | Progress files of workers. | the plugin | ignored |
| `.ok/reports/` | The full report of each worker. | workers | ignored |
| `.ok/stats.jsonl` | One line per finished worker run. | the plugin | ignored |
| `.ok/stats_outside.jsonl` | One line per finished CLI run. | the runner | ignored |
| `.ok/scratch/` | Temp files, designs, reviews. Safe to delete. | workers | ignored |

`.ok/.gitignore` ignores the last 5. A search from the project root skips them, so search them with an explicit path.

## What changed in 0.8.2

- Okay runs only with Claude Code as the main session. Codex is no host: the skills, the installer, the Codex host file and `codex_stats.py` are gone.
- `providers/claude.json` lists Fable. A Fable subagent starts only when the user asks for it in plain words, and then it must start.
- The Codex example says that it is good at audio.
- Codex stays an outside provider: a Claude main session starts it as a CLI run through `run_provider.py`.
- `/ok-rules` deletes `.ok/hosts/codex.md` and `.ok/tools/codex_stats.py` of the project.

## What changed in 0.8.1

- Slim worker types on Claude: `ok-worker` has the file tools, the shell and the web. `ok-worker-mcp` has the same, and it loads an MCP tool with `ToolSearch`. `/ok-init` and `/ok-rules` copy both to `~/.claude/agents/`, and `.ok/hosts/claude.md` names them.
- Why: a worker reads its start again in each call. In 1 project with 1 MCP server of about 50 tools, a `general-purpose` worker started with about 22,000 tokens, `ok-worker` with 9,700 and `ok-worker-mcp` with 10,600.
- Give a worker type no `tools` list with `mcp__<server>__*` and no `ToolSearch`: each tool of the server then loads in full. That start was 52,000 tokens.
- `/ok-rules` adds each line of the plugin's `gitignore` template that `.ok/.gitignore` lacks.

## What changed in 0.8.0

- The rules say "hard worker" and "light worker" and name no model. HANDOFF.md "Workers" names the provider, the model and the effort of each, per host.
- Providers: `.ok/providers/` holds 1 JSON per provider. The runner `run_provider.py` starts a CLI run of an outside provider, keeps its card, and writes its line to `.ok/stats_outside.jsonl`.
- Own models as subagents, other providers as a CLI run.
- Host files: `.ok/hosts/claude.md` holds what is special to the host. The rules hold no host words.
- A worker starts no worker. It asks the orchestrator.

## What changed in 0.7.3

- The prune rule of the handoff has a test for each line: must a later agent act on it, or does that agent do a wrong thing without it? If not, the line goes. In 0.7.2 the handoff kept lists of done work and of what the user liked.
- The handoff template has no "Done" line under "Current State". The plan shows what is done.

## What changed in 0.7.2

- In a project with no `.ok/` folder, Okay is silent. It adds no block to a worker prompt, writes no progress file, opens no pane and polls nothing. Each Okay command but `/ok-init` answers one line that names `/ok-init`.
- Okay starts in the session when `/ok-init` makes `.ok/`, with no restart.
- The progress files are always in `.ok/progress/`. The scratchpad and `.claude/progress/` are no longer used.

## What changed in 0.7.1

- The rules name what the orchestrator writes when a worker ends and nothing needs the user: 1 line of at most 8 words. In 0.7.0 it wrote a full report after each worker.

## What changed in 0.7.0

The orchestrator uses fewer tokens: each turn reads the whole context again, so the context and the turn count matter.

- A worker writes its full report to `.ok/reports/<task id>_<short name>.md`. Its final message is at most 8 lines. The mod names the path at the worker's start.
- A brief is at most 12 lines and names a template in `.ok/briefs/`.
- `python .ok/tools/mark.py <task id> <mark>` sets a mark and adds one line to `.ok/journal.md`. HANDOFF.md is written whole only at the end of a stage or a session.
- The orchestrator sends the next brief and the mark in one answer, and reports to the user less often.
- A brief gives a budget of tool calls. Each stats line holds `toolCalls`.

## The Stages tab

```
Stages   Workers               Hide completed: on
●  S10 Feedback 2/2                         ▸
│
◉  S11 Movers 1/3  in work                  ▾
│  ┌──────────────────────────────────┐
│  │ ✓ T11.0 Design                   │
│  │ ◉ T11.1 Clock and lift           │
│  │   🧱 T11.1 Clock and lift        │
│  │      Opus 5.5 · high             │
│  │      Steps 6/10                  │
│  │      Writing lift scenarios      │
│  │ ○ T11.2 Walker                   │
│  └──────────────────────────────────┘
│
◆  S14 Play test 0/1  your turn             ▾
│  ┌──────────────────────────────────┐
│  │ ◆ T14.1 Play and give feedback   │
│  └──────────────────────────────────┘
│
○  S15 Release 0/1                          ▾
   ┌──────────────────────────────────┐
   │ ◇ T15.1 Sign the store page      │
   └──────────────────────────────────┘
```

- The stages file is always `<project root>/.ok/stages.md`. No setting changes it.
- One line runs down the left. Each stage has a node on it. Node colors: green in work, blue done, red blocked, purple your turn, grey next.
- A stage name is bright. Its id (`S11`) takes the color of its node. Task lines are a quieter grey. One empty row sits between stages.
- Bold means "you must act now": only the name of a `[U]` task is bold. Worker titles in cards are bold too.
- An open stage shows its notes and tasks in a box. A done stage is one line. The `▸` / `▾` at the end of a stage opens or closes it.
- A task with an `@` link to a worker shows that worker's card live under the task. When the worker is done, the card shrinks to one small line: icon, steps and `Now:`.
- In a pane that is open with no `.ok/` folder, the tab says `No .ok/ folder in this project. Run /ok-init.` With the folder and no file, it says `No stages file at .ok/stages.md`. With no stages in the file, it says `No stages in <path>`.
- The pane reads the file on a 1.5 s poll, and again only when its time or size changes.
- In the terminal, each line is cut at the edge, and an icon that a terminal may draw at another width (such as `⌨️`) shows as `•`.

### The format of `stages.md`

```
# Game plan
## S11 Movers
One short note.
- [x] T11.0 Design
- [>] T11.1 Clock and lift @T11.1 Clock and lift
- [ ] T11.2 Walker
- [!] T11.3 Saw: waits for a value
- [u] T11.4 Play the movers
- [U] T11.5 Pick the lift speed
```

- `# ` line: the title of the plan. The pane does not show it.
- `## ` line: one stage. Other text under a stage is a note for the user, drawn dim. The pane does not show text between the title and the first stage.
- Task marks: `[x]` done, `[>]` in work, `[ ]` next, `[!]` blocked, `[u]` your task that is not due yet (empty diamond `◇`, plain), `[U]` your turn now (filled diamond `◆`, bold, and the stage says "your turn"). Any other mark counts as next. The orchestrator changes `[u]` to `[U]` at the moment the task is due.
- ` @<worker title>` at the end of a task links it to the card with that title (the `description` of the Agent call). Case and outer spaces do not matter. With two such cards, the newest wins.
- The state of a stage comes from its tasks: blocked if one is blocked, else your turn if one is `[U]`, else in work if one is `[>]`, else done if all are done, else next. A `[u]` task counts as next.
- The parser accepts `*` and `+` bullets, an upper case `X` and Windows line ends. A task before the first `## ` line goes into a stage with no name.

## The Workers tab

```text
◆ Main  Fable 5.2 · high
  6 agents  ● 4 run  ● 1 done  ● 1 blocked
├▶🔭 Telescope layout   Opus 5.5   ███░░░ 4/8
│ ├▶💥 Attack on room 2 Robin 6.3  ███░░░ 3/6
│ │ └▶🧪 Probe of the … Sonnet 5.5 ██░░░░ 1/3
│ └▶💠 Second view      Wren 4     ███░░░ 2/4
└▶🌿 Briar Walk fixes   Opus 5.5   ██░░░░ 2/7
```

**Main** is the current session. Okay shows its model and the effort requested on the latest model step when the model matches. Before that step, or if it gives no effort, the model appears alone.

The counts include every worker with a progress file written since the session started, even when its row is hidden. **Hide completed** starts on. A done worker stays visible while any descendant is still running or blocked. Turn the switch off to see every worker.

Each arrow points to a worker. Its children sit two columns farther right. If a branch gets too deep, `⋮ 3  Trace the timeout` above an arrow gives the parent's depth and title. Main is at depth 0.

A row shows the icon, title, model and steps. It drops a leading ID such as `T47.21` or `S12`. The Stages tab keeps the full title. A long title ends in `…`. At 72 columns or more, the row also shows `Now:` after the steps.

The terminal lays a row out in character cells, as above. VS Code, Desktop and the phone apps lay it out in boxes: the row fills the pane, the title takes all free room, and the model, effort letter, bar and steps stand in fixed cells at the right, in line on all rows. There the bar is a thin line in the state color.

The bar is green while running, blue when done and red when blocked. Blocked step counts are red too. After 15 minutes without a change, a running worker's bar turns orange. It still counts under run.

A row shows the effort as 1 colored letter after the model name: `L` low in yellow, `M` medium in orange, `H` high in the normal text color, `X` xhigh in red, `F` max in purple. An unknown effort shows no letter. Click a row to open its card below it. Outside the terminal, click the `▸` at the left of the icon. It turns to `▾` while the card is open. The card keeps the original title, model and effort, steps bar, `Now:` text and any orange `Slow:` line. Click the row again to close it. The pane remembers open cards through updates and tab switches.

**Align** orders siblings and keeps each branch together. Top puts running workers first, newest first. Bottom reverses that order and seats the chart near the prompt. The pane remembers the selected tab, alignment and each tab's own Hide completed choice across sessions.

### Naming a parent

- When a worker calls Agent, Okay copies the spawn's `parentAgentId` into the child's progress file. Write nothing extra.
- When a worker asks the main session to start a child, copy the requester's full `Agent:` value from its progress file. For `Agent: a1b2c3`, put `Parent: a1b2c3` on its own line in the **child's Agent prompt**. Okay writes the line into the child's file. A direct caller takes precedence.
- An outside tool or a worker can write the same `Parent: a1b2c3` line in the **child's progress file** under `.ok/progress/`. Give the child its own unique `Agent:` value if it can have children. IDs are case sensitive. A missing or unknown parent puts the worker under Main.

### Model names and colors

Okay ships no model list. To set names and colors, make `.ok/models.json` in the project. It is a JSON list, and each entry is `[text to find, name to show, color]`. For example, `["my-model-id", "My model", "ide"]` shows **My model** in blue. The first case-insensitive substring match wins. Okay checks the model ID when available, otherwise the name on the `Model:` line, without the effort. An empty name keeps the short name and version.

A color is a theme color such as `claude` (orange), `ide` (blue) or `success` (green), or a hex color. Only the name takes the color. Effort stays dim. A worker's effort comes from its `Model:` line or a matching model step. Missing or invalid settings and unmatched models leave the usual names uncolored. The pane picks up edits on its regular poll. The Stages tab keeps the original card text.

## What the mod does

- **On each spawn**, it writes the head of a new progress file `<slug-of-description>-<id>.md`: title, `Icon:` (when the spawner gave one), `Model:` and `Now: Starting`. Then it adds a short block to the subagent's prompt. The block gives the file path and the rules. A `<report-file>` block before it names `.ok/reports/<task id>_<short name>.md` (a free name: `_2` and up when it is taken).
- **When a subagent ends**, it sets `Now: Done`, or `Now: Blocked: stopped` or `Now: Blocked: failed`, if the agent did not. It then adds one line to `.ok/stats.jsonl`.
- **When a subagent is resumed** with more work (for example by `SendMessage`), it sets `Now: Resumed`, so the card shows work again.
- Agents of the types `Explore`, `Plan` and `claude-code-guide` cannot write files. They get a card, but no block in their prompt.
- Teammates and workflow agents are left alone.

## Where the progress files go

The files go to `.ok/progress/`. A project with no `.ok/` folder gets no progress files.

The folder needs a permission rule for edits there, or each worker edit of its progress file asks for your approval. For example, allow `Edit(.ok/progress/**)` and `Write(.ok/reports/**)` in the project's `.claude/settings.local.json`.

No setting moves the folder. `"AGENT_PROGRESS_INJECT": "off"` in the `env` block of a settings file turns the injection off. The pane still shows the files of the folder.

## The progress file format

```
# Fix the login test
Icon: 🔍
Model: Opus 5.5 · high
Agent: a1b2c3
Now: rerun the failing test
Slow: server starts late, checking why
- [x] 1. Read the test
- [ ] 2. Find the cause
```

- `# ` line: the title. `Model:` and `Agent:` the mod writes. The card does not show `Agent:`. It lets the mod find the file to mark `Done` or `Resumed`.
- `Icon:` one emoji. To choose it, put a line `Icon: <emoji>` in the prompt of the Agent call. Without that line, the agent picks one.
- `Now:` at most 5 words and 32 characters. At the end: `Done` or `Blocked: <reason>`.
- `Slow:` only while something unexpected slows the agent: at most 6 words and 40 characters.
- `- [ ]` and `- [x]` lines: 5 to 12 steps. The bar counts them.

## Stats

Each line of `.ok/stats.jsonl` is one finished run of a worker:

```json
{"title":"T1.1 Login form","agent":"a1","model":"Opus 5.5","effort":"high","start":"2026-12-01T10:00:00.000Z","end":"2026-12-01T10:01:30.000Z","wallSeconds":90,"stepsDone":2,"stepsTotal":3,"state":"done","now":"Done","reason":"answer","resumes":0,"modelId":"claude-opus-5-5","tokens":{"input":10,"output":200,"cacheRead":3000,"cacheWrite":400},"toolCalls":42}
```

A CLI run of an outside provider writes the same kind of line to `.ok/stats_outside.jsonl`, plus `provider`. It has `tokens` only when the provider script reports them.

A resumed worker adds one more line when it ends again, with `resumes` one higher. `wallSeconds`, `tokens` and `toolCalls` count that run alone. `tokens` and `modelId` are there when Claude Code reported usage for the run. `toolCalls` is there when the mod saw at least one tool call of the run: it counts the `tool.call` events of that agent, so a reload of the mod during a run loses the count so far.

`python .ok/tools/agent_stats.py` reads the session transcripts and prints about 5 lines per worker of the newest session: wall time, tool wait, model time, tokens, time per tool, failed results, files edited 3 or more times. `--totals` prints the sums over all those workers instead: the tools with the most time, the failed results that repeat, the `Time sinks:` lines that workers wrote, a count of the stats lines, and the runs with the most tool calls (with end time and tokens) when the lines have `toolCalls`. `--all` reads every session of the project. Agent ids as arguments pick those workers.

## Install

- **All your projects**: copy this folder to `~/.claude/skills/okay/`.
- **One project**: copy this folder to `<project>/.claude/skills/okay/`. Claude Code loads it after you trust the folder.
- **One session**: `claude --plugin-dir <path to this folder>`.

Then run `/reload-plugins` (or start a new session). The pane needs Claude Code 2.1.299 or newer in the VS Code extension. The CLI and the Desktop app also draw it.

## Tests

- `claude plugin test` in this folder runs the mod's tests.
- `python tests/check_texts.py` checks that the templates and prompts still hold their rules. Its last line is `TEXTS_OK` or `TEXTS_FAILED <count>`.
- `python tests/check_mark.py` runs `tools/mark.py` on temp plan files. Its last line is `MARK_TESTS_OK` or `MARK_TESTS_FAILED <count>`.
- `python tests/check_providers.py` runs `tools/run_provider.py` with a fake provider and checks the example JSON files. Its last line is `PROVIDERS_OK` or `PROVIDERS_FAILED <count>`.

## Cost

The blocks add about 1,000 characters (about 280 tokens) to each subagent prompt. The agent then reads its file once and makes a few small edits: roughly 1,000 to 3,000 tokens per subagent.
