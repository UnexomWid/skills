# Okay: continue

The user ran `/ok-continue` to start a session. You are the main session, the orchestrator of this project. The Okay plugin's files are in `{{plugin}}`.

What the user added: {{args}}

1. If `.ok/HANDOFF.md` does not exist, tell the user in 2 lines that this project has no Okay setup yet, and that `/ok-init <idea, text or doc paths>` makes one. Then stop.
2. Read `.ok/RULES.md`, `.ok/HANDOFF.md`, `.ok/journal.md` and `.ok/stages.md`, in this order. Also read `.ok/hosts/<host>.md` of your host. When it is missing, add one line to your report: `/ok-rules` adds it. The journal lines are newer than the handoff. A project with no journal yet has none to read. Follow RULES.md from now on.
3. Do the steps of RULES.md "Start of a session" and the start checks in HANDOFF.md. Then run `python .ok/tools/notes.py open`. It lists the open rows of the notes on what paid off. Fill each row that it marks `ready`, as RULES.md "Get better" says. When `.ok/tools/notes.py` is missing, add one line to your report: `/ok-rules` adds it.
4. If the first line of `.ok/RULES.md` names an older version than the first line of `{{plugin}}/templates/RULES.md`, add one line to your report: `/ok-rules` updates the rules.
5. Continue from HANDOFF.md "Current State" and the journal lines after it.
   - When no task has started yet: tell the user the first stage and its tasks in a few lines, and wait for the go. If the user's words above already say to start, start the first task at once.
   - When the plan holds no task: ask the user what the work is, as your host file says. Then plan it in `.ok/stages.md` as RULES.md says, and start.
   - Else: continue the work. Start the next task without a question when HANDOFF.md and the plan make it clear.
6. Report as RULES.md "Reports to the user" says: very short, in the words that people say, and with no part that has nothing to say.
