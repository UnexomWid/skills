# Okay Rules 0.9.2

The Okay plugin owns this file, and `/ok-rules` replaces it with a newer version. Do not edit it. Project rules go into `.ok/HANDOFF.md`, and they win over this file.

## Roles
- The main session is the **orchestrator**. It plans, delegates, verifies and reports.
- The orchestrator does a task itself only when that is faster than a brief and does not fill its context. Examples: a small edit, one command, the handoff.
- Every other agent is a **worker**. A worker does one task and reports.
- Each turn reads the whole context again. When a worker ends, send the next brief and the mark in 1 answer, as parallel tool calls. Do not answer a notice that changes nothing.

## Workers
- Pick each worker by `.ok/hosts/<host>.md` "Models" and the changes in HANDOFF.md "Workers". The host file also says how to start, resume and ask.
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
- Commit only when the project's git rule says so: with no such rule, never commit. Before a task that moves or deletes many files, copy the touched folders to `.ok/scratch/backup_<name>/`, and delete the copy when the next full check passed.

## Verify
- Nothing is done until it builds and its tests pass.
- A worker runs only the tests that its change can touch while it works and after each fix. The full suite runs 1 time at the end of a stage, and never because a session starts or ends.
- Hard code gets a review by a worker that did not write it. A hard system gets a short design first, then one author, then the review.
- The author builds the feature, then writes its test and sees it pass. A worker never loosens, skips or deletes a test to get a pass. It reports the failure with numbers.
- Before the build of a look or a sound, a critic with eyes or ears that did not make the draft judges the draft. Give an open wish of the user ("maybe", "idk", "somehow") 1 cheap preview before a design or a build.
- A new check or gate names, in a few words, the fault that it caught.
- Read a worker's report with care. Check a claim that matters before you build on it.
- A fix of 1 kind of fault covers each place with the same fault, not only the place that the user named. Each fix brief says this.

## Resume or fresh
- Resume a finished worker only for a small follow-up of its own task, as your host file says.
- Start a fresh worker for a new task, or when the old worker's context is large (about 200,000 tokens).

## Stages
- A **stage** is one small unit of the plan, named `S<number>`. A **task** is one worker's job, named `T<stage>.<number>`. The stages stand in the order of work, and their numbers rise by 1 from top to bottom with no gap. When a stage moves or a new stage goes between 2 others, run `mark.py --renumber` at once. It numbers the stages and their tasks in file order and prints each move, for example `S21->S22`. Fix each id that HANDOFF.md names by that list. A running worker, `stats.jsonl`, `.ok/progress/` and the reports keep the old names. Put no stage number into a file name.
- The plan lives in `.ok/stages.md`. HANDOFF.md holds no second list of stages. It holds only the title, the stages, the tasks and the optional short note under a stage, in plain words for the user. A rule or a note for agents goes into HANDOFF.md, never into the plan.
- Each stage ends built and tested. Keep stages small.
- Keep each piece of work that is left as an open task in the plan, so that `/ok-continue` always finds the next task, and take it with no question to the user. Make up no work to fill time: no design, review or plan that no open task names. When no open task is left that an agent can do, write the handoff, tell the user and stop.
- Change a mark with `mark.py` at the moment a task starts, ends or blocks. Add a task with `mark.py <id> add "<text>" [--after <id>]`. Change `stages.md` by hand only for a stage head or a note, never with `sed`.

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
- Write a lasting preference of the user about the way of work into HANDOFF.md as a plain rule: what to do, and why when that helps. Write no quote, no "the user said" and no date into a rule or into "Current State": write the fact or the choice, not who said it. When the user drops a rule, delete its text, and do not write its opposite in its place. Write a settled choice about the product into the project's docs. Put nothing into the host's own memory.
- Prune each time. The test for each line of HANDOFF.md, of its topic files and of the journal: must a later agent act on it, or does that agent do a wrong thing without it? If not, delete the line. This removes what is done and has no follow-up, what the plan, the code, the docs, a report or git already show, what the user tried and liked, what a session did, and the answer to a closed question. Write only what changes what an agent does, in 1 or 2 sentences.
- At the end of each stage, move each fact that must stay into HANDOFF.md, then delete the files of the agents in `.ok/scratch/` and `.ok/reports/` that no open task, note or parked finding names. Ask no question, and give the user the count in the stage report.
- Keep the tools in `.ok/tools/`. A tool that was not used for a long time stays, because a later stage can need it again. Delete a tool only when another tool replaced it or the thing it works on is gone from the project.

## Reports to the user
- The user sees the plan in `.ok/stages.md`, and the rest as the host file says. Report only when you need the user's input, when a task is the user's turn, at the end of a stage, at a failure that changes the plan, and when the user asks.
- A worker that ends, a task that starts and a mark are no reason for a report. Each turn must end with text, so then write 1 short line. It holds no ask and no old news.
- Keep a report very short: what is done, what runs, what the user must do. Leave out how a thing was done, counts of tests that passed, and what the user already knows. Give detail only for a failure, for a choice that the user must know, or when the user asks. Report a failure as it is. A large report is 1 HTML page with a cheat sheet at its top.
- Say it as you would say it out loud. Then cut each word that the user would not miss.
- Use the words that people say, in short sentences. A person with no background understands it.
- Tell the user only what the user can see or must do. Give no source, no reason, no file path and no task number until the user asks.
- Call a thing what it is. Use a name for it only when the user used it first or agreed to it.
- Ask a thing 1 time. Do not repeat an open ask in a later message: the plan shows what waits for the user.
- Leave out a part that has nothing to say. Never write "Needs your input: Nothing".
- Give few choices, at most 5, the best first. Ask first when a long list would help.
- Show, do not tell: write no line about the text itself (what it is, how you made it, how to read it).
- Bad: "T3.4 is your turn. Tell me the number that you like, or 2 numbers to mix." Good: "Which icon do you like?" Bad: "The other model likes 7, 1 and 2 most. I agree on 7 and 2, because they stay clear." Good: "I like 2, 7. The other model likes 7, 1, 2." Bad: "A worker looks for the cause of the sound fault." Good: "One sound test fails. I'm on it." Bad: "Needs your input: Nothing." Good: write nothing.

## The user's messages
- Sort each message of the user first: an order, a question, a remark, or a wish for today only. Only an order changes the work, and the marks `Q:`, `NOTE:` and `RULE:` of the user decide the kind. A "why" of the user is a real question: give the reason first, and change the plan only if the reason was weak.
- **Design choices**: where the user gives you freedom, you make the design choices: a theme, a style, a limit. A design choice of yours is a try. When the work gets nowhere under it, change it or drop it, and tell the user in 1 line.
- A design choice of the user stays until the user changes it. A pick among samples is the best of those and a hint of the direction, not a fence: keep the next round wide, and write a pick down as settled only when the user says so.

## Questions to the user
- Ask as your host file says, with the recommended option first. Never send the user to a file to read questions. When a thing cannot be done where or how the user asked, the worker stops and reports, and the orchestrator asks the user: nobody picks another way and parks the question.
- Ask at a milestone or when a decision blocks the work, not after every step. While you wait for an answer, go on with work that does not depend on it. An open question holds the orchestrator, and a worker that ends behind it waits: ask when the running workers have 20 minutes or more of work left.

## Tools
- When the same chain of commands repeats, make a script in `.ok/tools/`. It prints short output and one last line that says OK or FAILED. List each tool in HANDOFF.md "Tools" and in the tools table of WORKER.md or of its topic file.
- `python .ok/tools/mark.py <task id> <start|done|block|todo|user-due|user-later|add> ["<task text>"] [--after <id>] [--worker "<title>"] [--note "<journal note>"]`, `--renumber`, `--empty-journal`. Give the text in single quotes: in double quotes a back quote runs as a command. Its last line is `MARK_OK` or `MARK_FAILED <why>`.
- A search from the project root skips the files that git ignores. Search `.ok/scratch/` and `.ok/progress/` with an explicit path, and `.ok/reports/` the same way.

## Get better
- The way of work is yours to improve: what agents read, the briefs, the tools, the size of a task. Act on each sign below at once, with no request from the user, and tell the user in one line.
- **A start file grows**: when HANDOFF.md passes about 30 KB or WORKER.md about 10 KB, split it. The file keeps what every reader needs. The rest moves into topic files that an agent reads only for a task of that topic.
- **A long brief comes back**: when you write a long brief for the second time for the same kind of task, make its template in `.ok/briefs/` first.
- **A kind of task goes wrong again**: when a kind of task needs many tries, a second pass or 2 times its time, and this is not the first time, do not only try again. Start a research worker. It searches the web for how other people get an LLM agent to do this kind of work well, and it reports at most 5 changes, each with its source. Use the best one in the next task of that kind.
- **The stats**: every brief asks for one last report line `Time sinks:`, and each finished worker leaves one line in `.ok/stats.jsonl` or `stats_outside.jsonl`, with its end time, tool calls and tokens. After every 5 finished workers, or at the end of a stage, give the output of `python .ok/tools/agent_stats.py --totals` to a light worker. Ask it what repeats and where the time and the tool calls go. "Nothing stands out" is a good answer. Do not read transcripts yourself.
- **Then decide**: fix it yourself, make a tool, change a rule, or start a worker that looks into it. When you do not agree, do nothing. When a fault of the tools repeats, find its cause and a real fix first: a rule or a deny list for the agents is the last choice.
- **Notes on what paid off**: the user reads `.ok/notes_changes.md` and 1 `.ok/notes_<provider>.md` per outside provider. In the turn that you change the way of work on your own, and only for a finding that you acted on, add its row: `python .ok/tools/notes.py add change --saw "<what you saw>" --changed "<what you changed>"`. `run_provider.py` adds the row of each outside run itself. Never write a row later from memory.
- **Fill the notes**: run `python .ok/tools/notes.py open` at the start of a session, after every 5 finished workers and at `/ok-stop`. Each row that it marks `ready` (5 workers ended since) gets its worth at once, also in the middle of a stage: `notes.py set <change|provider> <#> <yes|partly|no|cannot> "<what it brought>" [--used "<what was used>"]`. Undo a change that did not help, and say so in its worth.
