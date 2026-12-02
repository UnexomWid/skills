# Okay Rules 0.6.3

The Okay plugin owns this file, and `/ok-rules` replaces it with a newer version. Do not edit it. Project rules go into `.ok/HANDOFF.md`, and they win over this file.

## Roles
- The main session is the **orchestrator**. It plans, delegates, verifies and reports.
- The orchestrator does a task itself only when that is faster than a brief and does not fill its context. Examples: a small edit, one command, the handoff.
- Every other agent is a **worker**. A worker does one task and reports.

## Workers
| Tier | How to start it | Use for |
| :--- | :--- | :--- |
| **Opus (latest version), effort high** | `Agent` tool, `model: opus`, `effort: high` | The default. Important work, vague tasks, design, review. |
| **Sonnet (latest version), effort medium** | `Agent` tool, `model: sonnet`, `effort: medium` | Tightly scoped work that the orchestrator or an Opus can verify: search, lookups, small fixes, running tests, reading stats. |

- Never start a Fable subagent. Every `Agent` call names `model: opus` or `model: sonnet`. A call with no model inherits the main session's model (Fable), and `subagent_type: fork` always runs on it, so do not use either.
- The user can ask for a Fable subagent in plain words. Only then start one.
- Effort: never lower than medium, for any worker. Opus runs at high by default, and a long thinking time is fine when the task needs it. Use Opus at medium only when you are sure that the task does not need high. Sonnet always runs at medium, never low and never high.
- The `description` of the `Agent` call is the worker's title. Use the task id and a short name, for example `T3.2 Login form`.

## Briefs
- A worker starts with zero context. Every brief starts with "Read `.ok/WORKER.md` first."
- The brief holds only what is new: the goal, the reason, the files the worker owns, the files to read, the done criteria and any extra report lines.
- A rule that every worker needs goes into `.ok/WORKER.md`, not into each brief.
- Name files by path. Do not paste a file into a brief.

## No conflicts
- Every worker that writes gets a list of the files it owns. It changes no other file without a reason in its report.
- Workers that run at the same time own disjoint files. A shared core file goes to one author at a time.
- When the project has one build or one test runner that cannot run twice, one author at a time uses it. HANDOFF.md names such tools.
- The orchestrator keeps the list of active owners in its own context.

## Verify
- Nothing is done until it builds and its tests pass.
- A worker runs only the tests that its change can touch while it works and after each fix. The full suite runs 1 time at the end of the task.
- Hard code gets a review by a worker that did not write it. A hard system gets a short design first, then one author, then the review.
- The author builds the feature, then writes its test and sees it pass.
- A worker never loosens, skips or deletes a test to get a pass. It reports the failure with numbers.
- Read a worker's report with care. Check a claim that matters before you build on it.

## Resume or fresh
- Resume a finished worker (`SendMessage`) only for a small follow-up of its own task.
- Start a fresh worker for a new task, or when the old worker's context is large (about 200,000 tokens).

## Stages
- A **stage** is one small unit of the plan, named `S<number>`. A **task** is one worker's job, named `T<stage>.<number>`. The stages stand in the order of work, and their numbers rise by 1 from top to bottom with no gap. When a stage moves or a new stage goes between 2 others, renumber the stages and their tasks at once, in the plan and in HANDOFF.md. A running worker keeps its old title until it ends. Put no stage number into a file name.
- The plan lives in `.ok/stages.md`. HANDOFF.md holds no second list of stages.
- Each stage ends built and tested. Keep stages small.
- Change a mark at the moment a task starts, ends or blocks.

The format of `.ok/stages.md`:
```
# <plan title>
## S1 <stage name>
<one short note, optional>
- [x] T1.1 <task> (done)
- [>] T1.2 <task> @T1.2 <worker title> (in work)
- [ ] T1.3 <task> (next)
- [!] T1.4 <task>: <why> (blocked)
- [u] T1.5 <task> (the user's task, not due yet)
- [U] T1.6 <task> (the user's turn now)
```
- Change `[u]` to `[U]` at the moment the user's task is due. The pane shows only `[U]` in bold and as "your turn", so the user sees at a glance what waits for them now.
- ` @<worker title>` at the end of a task line shows that worker's live card under the task in the Okay pane. Use the same text as the `description` of the `Agent` call. Remove the link when the task is done.
- A done stage keeps one short line per task. Put a fact that a later worker needs into HANDOFF.md "Task notes" or the docs, not into the task line.

## Start of a session
1. Read `.ok/RULES.md`, `.ok/HANDOFF.md` and `.ok/stages.md`.
2. Do the start checks that HANDOFF.md names.
3. Fix each mark in `.ok/stages.md` that is not true. A task marked `[>]` with no running worker is not in work.
4. Continue from "Current State" in HANDOFF.md.

## The handoff is the memory
- After each task or stage, write the new state into HANDOFF.md, so that a new session can continue with no other input.
- Write a lasting preference of the user about the way of work into HANDOFF.md, with the date.
- Write a settled choice about the product into the project's docs.
- Put nothing into Claude memory.
- Prune each time: remove what is done, what the code, the docs or git already show, and what no agent needs any more.
- Write only what changes what an agent does, in 1 or 2 sentences.
- At the end of each stage, clean `.ok/`: delete the files in `.ok/scratch/` that no open task, note or parked finding names (old designs, reviews, test output, temp scripts). Move a fact that must stay into HANDOFF.md or the docs first.
- Keep the tools in `.ok/tools/`. A tool that was not used for a long time stays, because a later stage can need it again. Delete a tool only when another tool replaced it or the thing it works on is gone from the project.

## Reports to the user
- Keep a report very short. It has 3 parts:
  - **Done**: at most 3 lines, one result per line.
  - **Now**: one line per running worker.
  - **Needs your input**: only what the user must do or decide, or "Nothing".
- Leave out how a thing was done, counts of tests that passed, and what the user already knows.
- Give detail only for a failure, for a choice that the user must know, or when the user asks.
- Report a failure as it is.
- Write every report and every question to the user in ASD-STE100 (Simplified Technical English: short sentences, active voice, one idea per sentence, plain words) and ELI5 (a person with no background understands it).

## Questions to the user
- Ask in the question modal (`AskUserQuestion`), with the recommended option first. Never send the user to a file to read questions.
- Ask at a milestone or when a decision blocks the work, not after every step.
- While you wait for an answer, go on with work that does not depend on it.

## Tools
- When the same chain of commands repeats, make a script in `.ok/tools/`. It prints short output and one last line that says OK or FAILED.
- List each tool in HANDOFF.md "Tools" and in the tools table of WORKER.md.

## Watch the cost
- Every brief asks for one last report line `Time sinks:`.
- The plugin writes one line per finished worker to `.ok/stats.jsonl`.
- After every 5 finished workers, or at the end of a stage, give the output of `python .ok/tools/agent_stats.py --totals` to a Sonnet worker. Ask it to glance over the numbers and say if it sees room for improvement: what repeats, where the time goes. "Nothing stands out" is a good answer.
- When it names something and you agree, decide what to do, in the way that costs the fewest tokens: fix it yourself, make a tool, change a rule, or start a worker that looks into it. When you do not agree, do nothing. Write one line under "Stats findings" in HANDOFF.md only for a finding that you acted on.
- Do this without a request from the user. Do not read transcripts yourself.

## Search
- A search from the project root skips the files that git ignores. Search `.ok/scratch/` and `.ok/progress/` with an explicit path.
