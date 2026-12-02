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
- Decent token savings: sometimes uses Sonnets for simple tasks, yep that's about it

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

## Commands

| Command | What it does |
| :--- | :--- |
| `/ok-init <idea, text or doc paths>` | Sets up Okay in this project. Claude reads what you passed and the project, asks you 3 to 5 questions, writes `.ok/`, adds one line to `CLAUDE.md`, plans the first stages, and waits for your go. |
| `/ok-continue [words]` | Starts a session. Claude reads `.ok/RULES.md`, `.ok/HANDOFF.md` and `.ok/stages.md` and continues from the handoff. With no setup, it runs `/ok-init`. |
| `/ok-rules` | Replaces `.ok/RULES.md` and the Okay tools in `.ok/tools/` with this version of the plugin, and says in 3 lines what changed. It never touches `.ok/HANDOFF.md`. |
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

## The `.ok` folder

| Path | Holds | Owner | Git |
| :--- | :--- | :--- | :--- |
| `.ok/RULES.md` | The generic way of work, the same text in every project. Its first line names the version. | the plugin | tracked |
| `.ok/HANDOFF.md` | This project only: what it is, where things are, project rules, tools, the current state. | the orchestrator | tracked |
| `.ok/WORKER.md` | What every worker reads first. | the orchestrator | tracked |
| `.ok/stages.md` | The plan. The Stages tab shows it. | the orchestrator | tracked |
| `.ok/tools/` | Scripts that agents call. `agent_stats.py` comes from the plugin. | both | tracked |
| `.ok/progress/` | Progress files of workers. | the plugin | ignored |
| `.ok/stats.jsonl` | One line per finished worker run. | the plugin | ignored |
| `.ok/scratch/` | Temp files, designs, reviews. Safe to delete. | workers | ignored |

`.ok/.gitignore` ignores the last 3. A search from the project root skips them, so search them with an explicit path.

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
- With no `.ok/` folder, the tab says `No .ok/ folder in this project. Run /ok-init.` With the folder and no file, it says `No stages file at .ok/stages.md`. With no stages in the file, it says `No stages in <path>`.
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
- `## ` line: one stage. Other text under a stage is a note, drawn dim. Text before the first stage is a note of the plan.
- Task marks: `[x]` done, `[>]` in work, `[ ]` next, `[!]` blocked, `[u]` your task that is not due yet (empty diamond `◇`, plain), `[U]` your turn now (filled diamond `◆`, bold, and the stage says "your turn"). Any other mark counts as next. The orchestrator changes `[u]` to `[U]` at the moment the task is due.
- ` @<worker title>` at the end of a task links it to the card with that title (the `description` of the Agent call). Case and outer spaces do not matter. With two such cards, the newest wins.
- The state of a stage comes from its tasks: blocked if one is blocked, else your turn if one is `[U]`, else in work if one is `[>]`, else done if all are done, else next. A `[u]` task counts as next.
- The parser accepts `*` and `+` bullets, an upper case `X` and Windows line ends. A task before the first `## ` line goes into a stage with no name.

## The Workers tab

```
Stages   Workers       Align: top   Hide completed: on
🔍  Fix the login test
    Opus 5.5 · high
    Steps 3/7  ███████░░░░░░░░
    rerun the failing test
    server starts late, checking why
```

Each card shows the icon, the title (the `description` of the Agent call), the model, a bar with the ticked steps, the `Now:` line and, only while it exists, the orange `Slow:` line. Bar colors: green while the agent runs, blue when done, red when blocked, orange when the file has not changed for 15 minutes. `Align:` switches between Top (running cards on top, the default) and Bottom (running cards at the bottom, near the prompt).

The tab shows the workers of this session: a progress file last written before the session started is not shown. Click a tab name to switch. The pane keeps the tab, the `Align:` choice and each tab's `Hide completed` switch across sessions. `Hide completed` is on until you turn it off. It hides done stages and done tasks, or done cards.

## What the mod does

- **On each spawn**, it writes the head of a new progress file `<slug-of-description>-<id>.md`: title, `Icon:` (when the spawner gave one), `Model:` and `Now: Starting`. Then it adds a short block to the subagent's prompt. The block gives the file path and the rules.
- **When a subagent ends**, it sets `Now: Done`, or `Now: Blocked: stopped` or `Now: Blocked: failed`, if the agent did not. In a project with `.ok/`, it then adds one line to `.ok/stats.jsonl`.
- **When a subagent is resumed** with more work (for example by `SendMessage`), it sets `Now: Resumed`, so the card shows work again.
- Agents of the types `Explore`, `Plan` and `claude-code-guide` cannot write files. They get a card, but no block in their prompt.
- Teammates and workflow agents are left alone.

## Where the progress files go

In a project with a `.ok/` folder, the files go to `.ok/progress/`. Else they go to `<session scratchpad>/progress`, which subagents may write with no permission prompt. A session with no scratchpad uses `<project>/.claude/progress/`.

A folder inside the project needs a permission rule for edits there, or each worker edit of its progress file asks for your approval. For example, allow `Edit(.ok/progress/**)` in the project's `.claude/settings.local.json`.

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
{"title":"T1.1 Login form","agent":"a1","model":"Opus 5.5","effort":"high","start":"2026-12-01T10:00:00.000Z","end":"2026-12-01T10:01:30.000Z","wallSeconds":90,"stepsDone":2,"stepsTotal":3,"state":"done","now":"Done","reason":"answer","resumes":0,"modelId":"claude-opus-5-5","tokens":{"input":10,"output":200,"cacheRead":3000,"cacheWrite":400}}
```

A resumed worker adds one more line when it ends again, with `resumes` one higher. `wallSeconds` and `tokens` count that run alone. `tokens` and `modelId` are there when Claude Code reported usage for the run.

`python .ok/tools/agent_stats.py` reads the session transcripts and prints about 5 lines per worker of the newest session: wall time, tool wait, model time, tokens, time per tool, failed results, files edited 3 or more times. `--totals` prints the sums over all those workers instead: the tools with the most time, the failed results that repeat, the `Time sinks:` lines that workers wrote, and a count of the stats lines. `--all` reads every session of the project. Agent ids as arguments pick those workers.

## Install

- **All your projects**: copy this folder to `~/.claude/skills/okay/`.
- **One project**: copy this folder to `<project>/.claude/skills/okay/`. Claude Code loads it after you trust the folder.
- **One session**: `claude --plugin-dir <path to this folder>`.

Then run `/reload-plugins` (or start a new session). The pane needs Claude Code 2.1.299 or newer in the VS Code extension. The CLI and the Desktop app also draw it.

## Tests

- `claude plugin test` in this folder runs the mod's tests.
- `python tests/check_texts.py` checks that the templates and prompts still hold their rules. Its last line is `TEXTS_OK` or `TEXTS_FAILED <count>`.

## Cost

The block adds about 700 characters (about 200 tokens) to each subagent prompt. The agent then reads its file once and makes a few small edits: roughly 1,000 to 3,000 tokens per subagent.
