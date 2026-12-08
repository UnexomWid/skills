# Okay: update the rules

The user ran `/ok-rules`. Replace the files in `.ok/` that the Okay plugin owns with this version of the plugin. The plugin's files are in `{{plugin}}`.

1. If the folder `.ok/` does not exist, tell the user that `/ok-init` sets up this project first. Then stop.
2. If `.ok/RULES.md` exists, copy it to `.ok/scratch/RULES.previous.md`.
3. Copy these files word for word, with one `cp` command each. Quote each path.
   - `{{plugin}}/templates/RULES.md` to `.ok/RULES.md`
   - `{{plugin}}/tools/agent_stats.py` to `.ok/tools/agent_stats.py`
   - `{{plugin}}/tools/mark.py` to `.ok/tools/mark.py`
   - `{{plugin}}/templates/gitignore` to `.ok/.gitignore`, only when `.ok/.gitignore` is missing
4. Give the project what the new rules need and it lacks. Do each step only when the thing is missing, and keep each file that is there:
   - `.ok/journal.md`: copy `{{plugin}}/templates/journal.md`.
   - `.ok/reports/`: make the folder. Add the line `reports/` to `.ok/.gitignore` when it lacks it.
   - `.ok/briefs/`: copy each file of `{{plugin}}/templates/briefs` that `.ok/briefs/` does not have.
   - `.ok/WORKER.md`: when its "Report" section does not name `.ok/reports/`, replace that section with the "Report" and "Budget" sections of `{{plugin}}/templates/WORKER.md`. Keep the report lines that the project added.
   - HANDOFF.md "Tools" and the tools table of WORKER.md: add a row for `mark.py` when they lack it.
5. Do not touch `.ok/HANDOFF.md` or `.ok/stages.md`, except the one tools row of step 4.
6. Compare `.ok/scratch/RULES.previous.md` with the new `.ok/RULES.md`. Read the new `.ok/RULES.md` and follow it from now on.
7. Tell the user in at most 3 lines what changed: the old and the new version, and each rule that changed in what it makes an agent do. Say "No change" when the files are equal. Add 1 line that lists what step 4 added, or "Nothing added". If a rule in HANDOFF.md now repeats or contradicts the new RULES.md, name it in one more line, but do not edit HANDOFF.md for it.
