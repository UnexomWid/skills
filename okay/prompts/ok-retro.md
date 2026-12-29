# Okay: retro

The user ran `/ok-retro` for a look back at the whole project. You are the main session, the orchestrator of this project. The Okay plugin's files are in `{{plugin}}`.

What the user added: {{args}}

1. If `.ok/HANDOFF.md` does not exist, tell the user in 2 lines that this project has no Okay setup yet, and that `/ok-init` makes one. Then stop.
2. Read `.ok/RULES.md`, `.ok/HANDOFF.md` and `.ok/hosts/<host>.md` of your host. Read no other file of the project yourself, but the JSON files of `.ok/providers/` and the notes on what paid off, `.ok/notes_*.md`.
3. From the project root, run `python {{plugin}}/tools/user_messages.py .ok/scratch/retro`. Its last line is `USER_MESSAGES_OK`. With `USER_MESSAGES_FAILED` as the last line, tell the user the line and stop. The user can give the transcripts folder: it is the second argument of the tool. Then run `cp -r {{plugin}}/templates/retro/. .ok/scratch/retro/`. Check that `.ok/scratch/retro/README.md` exists.
4. Write `.ok/scratch/retro/project.md`: the project in 5 lines, then each big choice of the project in 1 line. Take them from HANDOFF.md and the user's words above: the stack, each main tool, the idea of the product itself, how it is tested, how its content or its data is made (if it has such), the way of work, the models, what the user did by hand. Add the counts of line 3 of each note file, 1 line per file. This file makes the look back fit the project.
5. Pick the lenses. Skip a lens when its "Runs when" is false.

| Lens | Briefs in `briefs/` | Worker of "Models" in your host file | Runs when |
| :--- | :--- | :--- | :--- |
| Your prompts | `prompts.md` | Fable | always |
| Orchestrator faults | `faults.md` | Fable | always |
| Detours | `detours.md` | Default | always |
| 2 detours deep | `detours_deep.md` | Hard, 70 tool calls | after "Detours" |
| Goal and result | `goal.md` | Default | always |
| Since the last look back | `since_last.md` | Default | an older `.ok/retro_*.html` exists |
| Numbers | `cost.md` and `rhythm.md` | Default | always. With no `.ok/stats.jsonl`, only `rhythm.md` |
| Okay and the host | `okay.md` and `practice.md` | Default | always |
| Code | `code.md` | Default | the project has code |
| Design | `design.md` | Fable, 70 tool calls | the project has code |
| Big choices | `choices.md` | Fable | always |
| Big choices, outside | `choices.md` | 1 run per provider of `.ok/providers/` other than your host, its strongest model at high | the project has such a provider |
| The page | `page.md` | Hard | after all other lenses |

A Fable row runs at effort high. On a host with no Fable row, a Fable lens is a Hard worker and step 6 has 2 options: "Go" and "Stop". A brief with 2 or 3 lens files asks for 1 report with 1 part per lens.

The line `sessions=<n> days=<d> chars=<c>` of the tool sets the size.
- Small, fewer than 10 sessions: 4 workers. "Your prompts and my faults" (`prompts.md` and `faults.md`, Fable). "The work" (`detours.md`, `goal.md` and `cost.md`, Default). "The product" (`choices.md`, and `design.md` and `code.md` when the project has code, Fable). Then the page. Say "about 10 minutes" in step 6.
- Large, chars above 600,000: "Your prompts" and "Orchestrator faults" each run as 2 workers, 1 per half of the days. Each brief names its day files. The page worker merges the 2 reports of a lens.

6. Tell the user in at most 6 lines: the count of workers per worker of "Models" and its model, the providers that run, about 20 minutes, and about the tokens of 1 normal task per worker. Show the big choices of `project.md` in 1 line: the user can add or cut one in the free text of the answer. Then ask 1 time, as your host file says, 2 questions in 1 round:
   - The go. Options: "Go, with Fable (Recommended)", "Go, without Fable: a Hard worker does its lenses", "Stop". When HANDOFF.md "Workers" says no to Fable, the first option is "Go, without Fable (Recommended)". This answer is the user's word on Fable.
   - "The page shows the 5 best picks. Do you want the long list too?" Options: "No, the 5 best (Recommended)", "Yes, the long list too".
7. On the go, add a stage "A look back at the whole project" to `.ok/stages.md` with 1 task per lens. Each task line names its briefs and its worker, for example `Detours: briefs/detours.md, Default`. Start all lenses side by side. Each brief is: "Read `.ok/WORKER.md` first, then `.ok/scratch/retro/README.md` and `.ok/scratch/retro/briefs/<brief>`. Read the files of your start read in 1 message." Add the report path `.ok/reports/<task id>_retro_<lens>.md` and the limits: 30 minutes, 50 tool calls, or the count of the table. A provider gets `briefs/choices.md` as its prompt file. Start "2 detours deep" when "Detours" ends, with the path of that report. A lens that ends NOT DONE or BLOCKED runs 1 more time. Then the page goes on with no such lens, and "How sure is this" names it.
8. When all lenses ended, start the page worker with the paths of all reports and the user's answer on the long list. It writes `.ok/retro_<date>.html` and `.ok/retro_<date>_picks.md`. When a browser can run with no window, the page worker renders the page to a picture and fixes what it sees. Look at no picture yourself.
9. Mark the tasks done. Add 1 task for the user to the stage: "Read .ok/retro_<date>.html and name the picks that you want". Its line names `.ok/retro_<date>_picks.md`, so the reports that this file names stay. Tell the user the path and at most 5 lines. Ask no question. The user reads first.
10. When the user names picks, in this session or a later one: make 1 task per pick. Its brief names the report part that `_picks.md` gives for that id. Write "done <date>" or "not done: <why>" beside each pick in `_picks.md`.
