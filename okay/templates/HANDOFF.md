# <Project> Handoff

<2 to 4 lines: what the project is, who it is for, and its main tech. This file holds only this project's rules and where the work stands. The generic way of work is in `.ok/RULES.md`.>

## Start checks
<Checks a new session runs before it continues, one per line, for example a build command. "None" when there are none.>

## Where to find things
| Path | Holds |
| :--- | :--- |
| `.ok/RULES.md` | The generic way of work. The Okay plugin owns it. |
| `.ok/WORKER.md` | What every worker reads first |
| `.ok/hosts/` | 1 file per lead host: how it starts, resumes and asks. The Okay plugin owns them. |
| `.ok/providers/` | 1 JSON per provider of worker models, and the scripts of the outside ones. `/ok-rules` never overwrites them. |
| `.ok/stages.md` | The plan: every stage and task with its mark. The user reads it. |
| `.ok/journal.md` | 1 line per task start, end or block since this file was last written. Read it after this file. |
| `.ok/briefs/` | Brief templates, 1 per kind of task |
| `.ok/reports/` | The full report of each worker |
| `.ok/tools/` | Scripts that agents call |
| `.ok/scratch/` | Temp files, designs, reviews. Safe to delete. |
| `.ok/notes_*.md` | The notes on what paid off: `notes_changes.md` for each own change of the way of work, 1 `notes_<provider>.md` per outside provider. The user reads them. |
| <path> | <what it holds> |

## Workers
<`.ok/hosts/<host>.md` "Models" gives the defaults. Here only the user's answer to the Fable question and each change of the user, 1 line each with the date, for example "- Fable may help (user, 2026-12-01).". A provider here has its JSON in `.ok/providers/`.>

## Project rules of the user
<One plain rule per line: what to do, and why when that helps, with no quote and no date, for example "- **Git**: never commit." Rules from the init questions go here. A rule that is open goes under "Open questions for the user".>

## Project rules of the agent
<One rule or design choice of an agent per line, as a plain rule with no date.>

## Tools
| Tool | Command | Result |
| :--- | :--- | :--- |
| Set a mark | `python .ok/tools/mark.py <task id> <start\|done\|block\|todo\|user-due\|user-later\|add> ["<text>"] [--after <id>] [--worker "<title>"] [--note "<note>"]` | Sets the mark in `.ok/stages.md`, or adds the task, and adds a journal line. `--renumber` numbers the stages in file order. `--empty-journal` empties the journal. `MARK_OK ...` or `MARK_FAILED <why>` |
| Agent cost report | `python .ok/tools/agent_stats.py [--totals] [agent id ...]` | About 5 lines per worker of the newest session. `--totals` prints the sums over all its workers. |
| Notes on what paid off | `python .ok/tools/notes.py <open\|add\|set\|init> ...` | `open` lists the open rows of `.ok/notes_*.md` with their age and the workers since. `NOTES_OK ...` or `NOTES_FAILED <why>` |
| <name> | `<command>` | <its last line> |

## Current State (<date>)
- **Setup**: <for example "Okay set up on <date>. No task has started yet.">
- **Next**: <the first task to start, by id and name, for example "T1.1 Project skeleton".>
- **Partly done**: <what is started and where it stands>
- **Missing**: <what the plan still needs>
- **Known risks**: <what can break, one per line>

## Task notes
<Only what a later worker or session needs, one line per task id.>

## Parked findings
<Findings that wait until they bite, one line each.>

## Open questions for the user
<One question per line, with the recommended answer in brackets. Ask each one as the host file says when its stage comes up.>
