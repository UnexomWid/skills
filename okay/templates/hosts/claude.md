# Okay host: Claude Code

The lead reads this file at the start of a session on Claude Code. The Okay plugin owns it, and `/ok-rules` replaces it.

## Start a worker
- The host's own models are `.ok/providers/claude.json` (`"host": "claude"`). Start such a worker as a subagent with the `Agent` tool.
- Every `Agent` call names the `model` and the `effort` of "Models". A call with no model and `subagent_type: fork` run on the main session's model, so do not use either.
- Every `Agent` call names a worker type too. `subagent_type: ok-worker` is the default: it has the file tools, the shell and the web. `ok-worker-mcp` is for a worker that needs an MCP tool, and `general-purpose` for a worker that needs a skill. Why: a slim type starts with about half of the tokens of `general-purpose`, and a worker reads its start again in each call.
- The 2 slim types are the files `ok-worker.md` and `ok-worker-mcp.md` in `~/.claude/agents/`. `/ok-init` and `/ok-rules` put them there. A new file is not known at once: when the `Agent` tool does not know a type, use `general-purpose` for that call.
- The `description` of the `Agent` call is the worker's title.
- A worker of each other provider, Codex too, is a CLI run: run the `run_provider.py` command of RULES.md with the Bash tool and `run_in_background: true`. A notice comes when it ends.

## Models
The defaults of each project. HANDOFF.md "Workers" holds only what the user changed.
| Worker | Work | Model and effort |
| :--- | :--- | :--- |
| Light | Tightly scoped work: a search, a sort, a task that a test or a better model checks with ease | `model: sonnet`, `effort: medium` |
| Default | Each other task | `model: opus`, `effort: medium` |
| Hard | Core code, the base that later tasks build on (the tools for the workers, the checks, the test framework, a simulation), a change that touches several components, creative work | `model: opus`, `effort: high` |
| Fable | Critique, ideas, architecture, the big picture. Only when HANDOFF.md "Workers" says that the user allows Fable | `model: fable`, `effort: high`, never lower or higher |

The Fable question of `/ok-init`: "May Fable help with critique, ideas, architecture and the big picture?" Options: "Yes (Recommended)" and "No, only Opus and Sonnet".

## Resume a worker
- `SendMessage` to the worker's agent id resumes a finished subagent with its context.

## Ask the user
- Ask in the question modal (`AskUserQuestion`), with the recommended option first.
- The modal takes at most 4 questions per call. Use as few modals as the tool allows.
- When the user can pick more than 1 option, set `multiSelect`.

## What the user sees
- The Okay pane shows `.ok/stages.md` in its Stages tab, and a live card for each worker, subagent or CLI run.
- The Stages tab shows `[U]` in bold and as "your turn". It shows the live card of the worker that ` @<worker title>` names under its task.
- The plugin's hooks give each subagent its `<progress-file>` and `<report-file>` blocks, and write its line in `.ok/stats.jsonl`. These blocks are the start block of WORKER.md. The runner adds the `<progress-file>` block to a CLI run.
- The Okay commands are `/ok-init`, `/ok-continue`, `/ok-rules` and `/ok-stop`. The plugin runs `/ok-stop` by itself when a turn of the main session ends at 150,000 tokens of context or more.

## Project files
- The project's instruction file is `CLAUDE.md` at the root.
- When workers must ask for approval to edit files in the project, the user can allow `Edit(.ok/progress/**)` and `Write(.ok/reports/**)` in the project's `.claude/settings.local.json`.

## Limits
- Put nothing into Claude memory. The handoff is the memory.
