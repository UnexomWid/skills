# The look back: what each worker of it must know

The user asked for a look back at the whole project. The goal: learn what to do better next time. That covers the user's own prompts, the orchestrator, the Okay plugin, the tools, the product and the way of work.

- You only read. Write only your report file and the files that your brief names. Run no build and no test. Change no file of the project.
- The corpus in `.ok/scratch/retro/`: `index.txt` (the transcripts folder, then 1 line per session), `user_<day>.md` (each message of the user in time order) and `mid_work.txt` (typed while the orchestrator worked). `ANSWER` is an answer to a question of the orchestrator. `[INTERRUPT]` means that the user stopped the orchestrator. "(assistant said before, tail)" is the end of the orchestrator's text before a message. Check `mid_work.txt` before you write "the user never said X". `turns.tsv` has 1 row per message: the local time, the kind, the size, the wait of the orchestrator before it and the wait of the user after it. All times are local.
- `project.md` holds the project in 5 lines and its big choices.
- Other sources: `.ok/HANDOFF.md`, `.ok/stages.md`, `.ok/journal.md`, `.ok/reports/`, `.ok/stats.jsonl`, `.ok/stats_outside.jsonl`, the notes on what paid off `.ok/notes_*.md` (each own change of the orchestrator and each outside run, with its worth), and the git history when the project has git. Search a raw transcript only with a script. Never read one whole.
- Be honest and concrete. No praise as filler. A finding needs proof: a date, a task id, a short quote or a number. Say when a thing is your guess. A count by hand says so.
- Judge the user too. The user asked what the user can do better.
- Name no person and no project in a web query.
- The report: your brief gives the body and its size. With no size: at most 120 lines, plain short words, `## Findings` (each with **What happened**, **Cost** and **Change**: who does what) and `## Keep` (at most 5 lines). Each report starts with `## Top 5` (1 line each) and ends with `## Picks`, at most 3 lines, the best first: `<the act: it starts with a verb and names the file or the thing that changes> | <1 real case: a date and a quote or a number> | <where: global instruction file, Okay plugin, this project, or try next>`. Give no pick a title.
- Your final message: at most 8 lines.
