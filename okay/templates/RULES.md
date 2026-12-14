# Okay Rules 0.8.2

The Okay plugin owns this file, and `/ok-rules` replaces it with a newer version. Do not edit it. Project rules go into `.ok/HANDOFF.md`, and they win over this file.

## Roles
- The main session is the **orchestrator**. It plans, delegates, verifies and reports.
- The orchestrator does a task itself only when that is faster than a brief and does not fill its context. Examples: a small edit, one command, the handoff.
- Every other agent is a **worker**. A worker does one task and reports.
- Each turn reads the whole context again. When a worker ends, send the next brief and the mark in 1 answer, as parallel tool calls. Do not answer a notice that changes nothing.

## Workers
- HANDOFF.md "Workers" names the hard and the light worker of each host (provider, model, effort). `.ok/hosts/<host>.md` says how to start, resume and ask.
- The **hard worker** is the default: important work, vague tasks, design, review.
- The **light worker** does tightly scoped work that the orchestrator or a hard worker can verify: search, lookups, small fixes, running tests, reading stats.
- Effort: never lower than medium, for any worker. A hard worker runs at high by default, and a long thinking time is fine when the task needs it. Use it at medium only when you are sure that the task does not need high. A light worker always runs at medium, never low and never high.
- Each worker has a title: the task id and a short name, for example `T3.2 Login form`.
- A worker of the provider whose `host` is your host is a subagent of the host's worker tool. A worker of any other provider is a CLI run: `mark.py <task id> start --worker "<title>"`, then `python .ok/tools/run_provider.py run <provider> <model> <effort> <brief file> --title "<title>"` in the background. Its brief names the report. It ends with `EXT_OK <answer>` or `EXT_FAILED`. Its answer is advice until a check proves it.
- A worker starts no worker. It asks the orchestrator.

## Briefs
- A worker starts with zero context. Every brief starts with "Read `.ok/WORKER.md` first."
- A kind of task that repeats has a template `.ok/briefs/<kind>.md`: what to read, the steps, the done criteria, the report lines. The plugin ships review, design, build and research.
- A brief is at most 12 lines: "Read `.ok/WORKER.md` first, then `.ok/briefs/<kind>.md`.", the subject, the files the worker owns, what is special this time, and the limits.
- The limits are a time limit and a budget of tool calls. Each tool call reads the worker's context again.
- A rule that every worker needs goes into `.ok/WORKER.md`, not into each brief. A rule for one kind of task goes into its template or into a topic file that WORKER.md names.
- Name files by path. Do not paste a file into a brief. Name the report file of an earlier task, and do not tell its findings again.
- A worker writes its full report to `.ok/reports/<task id>_<short name>.md`. Its brief or its start block names that path.
- The worker's final message is at most 8 lines: the result, the verdict or the blocker, what you must decide or do next, and the path of the report. Read the report file only when you need a detail.

## No conflicts
- Every worker that writes gets a list of the files it owns. It changes no other file without a reason in its report.
- Workers that run at the same time own disjoint files. A shared core file goes to one author at a time.
- When the project has one build or one test runner that cannot run twice, one author at a time uses it. HANDOFF.md names such tools. The orchestrator keeps the list of active owners in its own context.

## Verify
- Nothing is done until it builds and its tests pass.
- A worker runs only the tests that its change can touch while it works and after each fix. The full suite runs 1 time at the end of the task.
- Hard code gets a review by a worker that did not write it. A hard system gets a short design first, then one author, then the review.
- The author builds the feature, then writes its test and sees it pass. A worker never loosens, skips or deletes a test to get a pass. It reports the failure with numbers.
- Read a worker's report with care. Check a claim that matters before you build on it.

## Resume or fresh
- Resume a finished worker only for a small follow-up of its own task, as your host file says.
- Start a fresh worker for a new task, or when the old worker's context is large (about 200,000 tokens).

## Stages
- A **stage** is one small unit of the plan, named `S<number>`. A **task** is one worker's job, named `T<stage>.<number>`. The stages stand in the order of work, and their numbers rise by 1 from top to bottom with no gap. When a stage moves or a new stage goes between 2 others, renumber the stages and their tasks at once, in the plan and in HANDOFF.md. A running worker keeps its old title until it ends. Put no stage number into a file name.
- The plan lives in `.ok/stages.md`. HANDOFF.md holds no second list of stages. It holds only the title, the stages, the tasks and the optional short note under a stage, in plain words for the user. A rule or a note for agents goes into HANDOFF.md, never into the plan.
- Each stage ends built and tested. Keep stages small.
- Change a mark with `mark.py` at the moment a task starts, ends or blocks.

The format of `.ok/stages.md`:
```
# <plan title>
## S1 <stage name>
<one short note for the user, optional>
- [x] T1.1 <task> (done)
- [>] T1.2 <task> @T1.2 <worker title> (in work)
- [ ] T1.3 <task> (next)
- [!] T1.4 <task>: <why> (blocked)
- [u] T1.5 <task> (the user's task, not due yet)
- [U] T1.6 <task> (the user's turn now)
```
- Change `[u]` to `[U]` at the moment the user's task is due, so the user sees at a glance what waits for them now.
- ` @<worker title>` at the end of a task line names the worker of that task. `mark.py <id> start --worker "<title>"` sets it. Every other mark removes it.
- A done stage keeps one short line per task. Put a fact that a later worker needs into the journal note, HANDOFF.md "Task notes" or the docs, not into the task line.

## Start of a session
1. Read `.ok/RULES.md`, your `.ok/hosts/<host>.md`, `.ok/HANDOFF.md`, `.ok/journal.md` and `.ok/stages.md`. The journal lines are newer than the handoff.
2. Do the start checks that HANDOFF.md names.
3. Fix each mark in `.ok/stages.md` that is not true. A task marked `[>]` with no running worker is not in work.
4. Continue from "Current State" in HANDOFF.md and the journal lines after it.

## The handoff is the memory
- When a task starts, ends or blocks, `mark.py` adds 1 line to `.ok/journal.md`: the time, the task id, the mark, the result in a few words, and what a later agent must know (often only the report path).
- Write HANDOFF.md whole only at the end of a stage, at the end of a session, or when the user says stop. Merge the journal lines into it, so a new session can continue with no other input. Then empty the journal with `mark.py --empty-journal`.
- Write a lasting preference of the user about the way of work into HANDOFF.md, with the date. Write a settled choice about the product into the project's docs. Put nothing into the host's own memory.
- Prune each time. The test for each line of HANDOFF.md, of its topic files and of the journal: must a later agent act on it, or does that agent do a wrong thing without it? If not, delete the line. This removes what is done and has no follow-up, what the plan, the code, the docs, a report or git already show, what the user tried and liked, what a session did, and the answer to a closed question. Write only what changes what an agent does, in 1 or 2 sentences.
- At the end of each stage, clean `.ok/`: delete the files in `.ok/scratch/` and `.ok/reports/` that no open task, note or parked finding names. Move a fact that must stay into HANDOFF.md or the docs first.
- Keep the tools in `.ok/tools/`. A tool that was not used for a long time stays, because a later stage can need it again. Delete a tool only when another tool replaced it or the thing it works on is gone from the project.

## Reports to the user
- The user sees the plan in `.ok/stages.md`, and the rest as the host file says. Report only when you need the user's input, when a task is the user's turn, at the end of a stage, at a failure that changes the plan, and when the user asks.
- A worker that ends, a task that starts and a mark are no reason for a report. Each turn must end with text, so then write 1 line of at most 8 words, for example `T3.2 done. T3.3 runs.` It holds no result, no list and no next step.
- Keep a report very short. It has 3 parts:
  - **Done**: at most 3 lines, one result per line.
  - **Now**: one line per running worker.
  - **Needs your input**: only what the user must do or decide, or "Nothing".
- Leave out how a thing was done, counts of tests that passed, and what the user already knows. Give detail only for a failure, for a choice that the user must know, or when the user asks. Report a failure as it is.
- Write every report and every question to the user in ASD-STE100 (Simplified Technical English: short sentences, active voice, one idea per sentence, plain words) and ELI5 (a person with no background understands it).

## Questions to the user
- Ask as your host file says, with the recommended option first. Never send the user to a file to read questions.
- Ask at a milestone or when a decision blocks the work, not after every step. While you wait for an answer, go on with work that does not depend on it.

## Tools
- When the same chain of commands repeats, make a script in `.ok/tools/`. It prints short output and one last line that says OK or FAILED. List each tool in HANDOFF.md "Tools" and in the tools table of WORKER.md or of its topic file.
- `python .ok/tools/mark.py <task id> <start|done|block|todo|user-due|user-later> ["<new task text>"] [--worker "<title>"] [--note "<journal note>"]` sets the mark and writes the journal line. Its last line is `MARK_OK` or `MARK_FAILED <why>`.

## Get better
- The way of work is yours to improve: what agents read, the briefs, the tools, the size of a task. Act on each sign below at once, with no request from the user, and tell the user in one line.
- **A start file grows**: when HANDOFF.md passes about 30 KB or WORKER.md about 10 KB, split it. The file keeps what every reader needs. The rest moves into topic files that an agent reads only for a task of that topic.
- **A long brief comes back**: when you write a long brief for the second time for the same kind of task, make its template in `.ok/briefs/` first.
- **A kind of task goes wrong again**: when a kind of task needs many tries, a second pass or 2 times its time, and this is not the first time, do not only try again. Start a research worker. It searches the web for how other people get an LLM agent to do this kind of work well, and it reports at most 5 changes, each with its source. Use the best one in the next task of that kind.
- **The stats**: every brief asks for one last report line `Time sinks:`, and each finished worker leaves one line in `.ok/stats.jsonl` or `stats_outside.jsonl`, with its end time, tool calls and tokens. After every 5 finished workers, or at the end of a stage, give the output of `python .ok/tools/agent_stats.py --totals` to a light worker. Ask it what repeats and where the time and the tool calls go. "Nothing stands out" is a good answer. Do not read transcripts yourself.
- **Then decide**: fix it yourself, make a tool, change a rule, or start a worker that looks into it. When you do not agree, do nothing. Write one line under "Stats findings" in HANDOFF.md only for a finding that you acted on, and later what the change brought. Undo a change that did not help.

## Search
- A search from the project root skips the files that git ignores. Search `.ok/scratch/` and `.ok/progress/` with an explicit path, and `.ok/reports/` the same way.
