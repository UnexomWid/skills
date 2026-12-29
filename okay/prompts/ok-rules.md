# Okay: update the rules

The user ran `/ok-rules`. Replace the files in `.ok/` that the Okay plugin owns with this version of the plugin. The plugin's files are in `{{plugin}}`.

1. If the folder `.ok/` does not exist, tell the user that `/ok-init` sets up this project first. Then stop.
2. If `.ok/RULES.md` exists, copy it to `.ok/scratch/RULES.previous.md`.
3. Copy these files word for word, with one `cp` command each. Quote each path.
   - `{{plugin}}/templates/RULES.md` to `.ok/RULES.md`
   - `{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`
   - `{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`
   - `{{plugin}}/tools/run_provider.py` to `.ok/tools/run_provider.py`
   - `{{plugin}}/tools/notes.py` to `.ok/tools/notes.py`
   - `{{plugin}}/templates/hosts/claude.md` to `.ok/hosts/claude.md`, after `mkdir -p .ok/hosts`
   - When your host is `claude`: `{{plugin}}/templates/agents/ok-worker.md` and `{{plugin}}/templates/agents/ok-worker-mcp.md` to `~/.claude/agents/`, after `mkdir -p ~/.claude/agents`. These are the worker types that the host file names.
   - `{{plugin}}/templates/gitignore` to `.ok/.gitignore`, only when `.ok/.gitignore` is missing
4. Give the project what the new rules need and it lacks. Do each step only when the thing is missing, and keep each file that is there:
   - `.ok/journal.md`: copy `{{plugin}}/templates/journal.md`.
   - `.ok/reports/`: make the folder.
   - `.ok/.gitignore`: add each line of `{{plugin}}/templates/gitignore` that it lacks.
   - `.ok/briefs/`: copy each file of `{{plugin}}/templates/briefs` that `.ok/briefs/` does not have.
   - `.ok/WORKER.md`: when its "Report" section does not name `.ok/reports/`, replace that section with the "Report" and "Budget" sections of `{{plugin}}/templates/WORKER.md`. Keep the report lines that the project added.
   - HANDOFF.md "Tools" and the tools table of WORKER.md: add a row for `mark.py` when they lack it. HANDOFF.md "Tools": add the row of `notes.py` from `{{plugin}}/templates/HANDOFF.md` when it lacks it.
   - The note files: run `python .ok/tools/notes.py init`. It makes each missing `.ok/notes_changes.md` and `.ok/notes_<provider>.md`. Its last line is `NOTES_OK`.
   - HANDOFF.md "Stats findings": move each line into `.ok/notes_changes.md` with `notes.py add change --when "<its date>" --saw "<the finding>" --changed "<the fix>"`, then `notes.py set` when the line says what the change brought. Then delete the section.
   - `.ok/providers/`: when your host has no provider file there, copy the provider JSON of your host: the file in `{{plugin}}/providers/` whose `host` is your host, and its script when it names one. Never overwrite or delete a file in `.ok/providers/`.
   - HANDOFF.md "Workers": when it is missing or still holds a "Hard worker" column, write the section of `{{plugin}}/templates/HANDOFF.md` after "Where to find things". Keep each old cell that `.ok/hosts/<host>.md` "Models" does not hold as 1 line, and ask the user the Fable question of "Models".
   - HANDOFF.md "Project rules": when it is 1 section, split it into the 2 sections of `{{plugin}}/templates/HANDOFF.md` by the source of each rule.
5. Delete `.ok/hosts/codex.md` and `.ok/tools/codex_stats.py` of the project when they exist.
6. Do not touch `.ok/HANDOFF.md` or `.ok/stages.md`, except the tools rows, the "Workers" section, the "Project rules" split and the move of "Stats findings" of step 4.
7. Compare `.ok/scratch/RULES.previous.md` with the new `.ok/RULES.md`. Read the new `.ok/RULES.md` and follow it from now on.
8. Tell the user in at most 3 lines what changed: the old and the new version, and each rule that changed in what it makes an agent do. Say "No change" when the files are equal. Add 1 line that lists what step 4 added, or "Nothing added". If a rule in HANDOFF.md now repeats or contradicts the new RULES.md, name it in one more line, but do not edit HANDOFF.md for it.
