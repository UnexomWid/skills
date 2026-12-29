# <Project> Worker Rules

Every worker reads this file first. The brief from the orchestrator gives the goal, the files you own and the done criteria. When the brief and this file disagree, the brief wins.

## Project
<2 to 4 lines: what the project is, its main tech, the repo root. Run all commands from the repo root.>

| Read | When |
| :--- | :--- |
| <path> | <when a worker reads it, for example "before you change any code file"> |

## Rules
- **Files**: change only the files that your brief says you own. If you need a change in another file, make the smallest change and list it in your report with the reason. A read-only task changes no file but the one output file in the brief.
- **Git**: <the project's git rule, for example "never run `git commit`, `git add`, `git stash`, `git checkout` or `git reset`. `git status`, `git diff` and `git log` are fine.">
- **Tests**: build the feature, then write its test and see it pass. Each assertion names the bug it catches. Never change, loosen or remove an assertion, remove a step or edit the test harness to get a pass. Report the failure with numbers.
- **Run what your change can touch**: while you work and after each fix, run only the tests that your change can touch. After a failed full run, run only the failed tests again until they pass. Run the full suite 1 time at the end of the task.
- **Do not disturb the user**: the user works on the same PC. Open no window, take no focus and send no input through the OS. Run tests headless or in the background.
- **Fix your own errors**: end with a clean build and passing tests, or report why not.
- **No workers of your own**: start no worker and no outside model. When you need one, say so in your report, and the orchestrator starts it.
- **No extra files**: write no notes or planning files. Temp files, designs and reviews go in `.ok/scratch/`.
- **No heredocs for code**: do not pass a script, JSON or code through a shell heredoc or `python -c`. The shell eats backslashes, quotes and newlines. Write the file with the Write tool (a script goes in `.ok/scratch/`), then run it. Change files with the Edit tool.
- **Search**: a search from the project root skips the files that git ignores. Search `.ok/scratch/` and `.ok/progress/` with an explicit path.
- **Text you write** (docs, reports): plain English, short sentences, active voice, one idea per sentence. No history of how a fact was found.
- **Unverified claims**: mark a claim about a library, a tool or a platform that you did not check in source, docs or a run as **[unverified]**.
<project rules for every worker, one line each>

## Tools
| Tool | Command | Result |
| :--- | :--- | :--- |
| <name> | `<command>` | <its last line, for example `OK` or `FAILED <step>`> |

## Progress file
The user watches all workers through their progress files. Your brief or your start block names your progress file and its format. Follow it, and keep the file true and short. If neither names one, write no progress file.

## Report
Write your full report to the path that your brief or your start block names: `.ok/reports/<task id>_<short name>.md`. When neither names one, use that path with your task id and a short name. The report has these lines, plus the lines your brief asks for.
- `Result:` DONE, NOT DONE or BLOCKED.
- `Changes:` each file and what changed. Mark each change outside your owned files.
- `Verify:` what you ran and its last line.
- `Open risks:` what is still weak or not checked.
- `Time sinks:` one line on what was slow or wasted.

Your final message is at most 8 lines: the result, the verdict or the blocker, what the orchestrator must decide or do next, and the path of the report file. The orchestrator reads the file only when it needs a detail.

## Budget
Your brief gives a time limit and a budget of tool calls. Each tool call reads your whole context again, so plan the calls, and batch the reads and edits that do not depend on each other. When you reach the budget, stop, write the report and say what is left.
