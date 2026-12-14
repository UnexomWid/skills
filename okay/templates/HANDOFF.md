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
| <path> | <what it holds> |

## Workers
<1 row per lead host. Each cell is a provider of `.ok/providers/`, one of its models and one of its efforts. `.ok/RULES.md` says when to use which.>
| Lead host | Hard worker | Light worker |
| :--- | :--- | :--- |
| <host, for example `claude`> | <provider · model · effort, for example `claude · opus · high`> | <for example `claude · sonnet · medium`> |

## Project rules
<One rule per line, each with its source and date, for example "- **Git**: never commit (user, 2026-12-01)." Rules from the init questions go here. A rule that is open goes under "Open questions for the user".>

## Tools
| Tool | Command | Result |
| :--- | :--- | :--- |
| Set a mark | `python .ok/tools/mark.py <task id> <start\|done\|block\|todo\|user-due\|user-later> ["<new text>"] [--worker "<title>"] [--note "<note>"]` | Sets the mark in `.ok/stages.md` and adds a journal line. `--empty-journal` empties the journal. `MARK_OK ...` or `MARK_FAILED <why>` |
| Agent cost report | `python .ok/tools/agent_stats.py [--totals] [agent id ...]` | About 5 lines per worker of the newest session. `--totals` prints the sums over all its workers. |
| <name> | `<command>` | <its last line> |

## Current State (<date>)
- **Setup**: <for example "Okay set up on <date>. No task has started yet.">
- **Next**: <the first task to start, by id and name, for example "T1.1 Project skeleton".>
- **Partly done**: <what is started and where it stands>
- **Missing**: <what the plan still needs>
- **Known risks**: <what can break, one per line>

## Task notes
<Only what a later worker or session needs, one line per task id.>

## Stats findings
<One line per finding: date, number of workers, the finding, the fix.>

## Parked findings
<Findings that wait until they bite, one line each.>

## Open questions for the user
<One question per line, with the recommended answer in brackets. Ask each one as the host file says when its stage comes up.>
